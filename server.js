const path = require("path");
const fs = require("fs/promises");
const express = require("express");
const session = require("express-session");
const passport = require("passport");
const dotenv = require("dotenv");
const rateLimit = require("express-rate-limit");
const cors = require("cors");

dotenv.config();

const requiredConfig = [
  "JWT_SECRET",
  "SESSION_SECRET",
  "ADMIN_LOGIN",
  "ADMIN_SENHA",
  "DATA_ENCRYPTION_KEY",
  "DATA_INDEX_KEY",
];
const missingConfig = requiredConfig.filter((key) => !process.env[key]);
if (missingConfig.length) {
  console.error(`Configuracao obrigatoria ausente: ${missingConfig.join(", ")}. Confira o arquivo .env.`);
  process.exit(1);
}
const { validarChavesCriptograficas } = require("./src/utils/crypto");
try {
  validarChavesCriptograficas();
} catch (err) {
  console.error(`Configuracao criptografica invalida: ${err.message}`);
  process.exit(1);
}

const { aplicarHeadersSeguranca } = require("./src/middlewares/security");
const { autorizarPagina } = require("./src/middlewares/auth");
const { iniciarHealthWorker } = require("./src/services/health-worker");

const authRouter = require("./src/routes/auth");
const profileRouter = require("./src/routes/profile");
const donoRouter = require("./src/routes/dono");
const resetSenhaRouter = require("./src/routes/resetSenha");
const lojasRouter = require("./src/routes/lojas");
const favoritosRouter = require("./src/routes/favoritos");
const agendamentosRouter = require("./src/routes/agendamentos");
const avaliacoesRouter = require("./src/routes/avaliacoes");
const denunciasRouter = require("./src/routes/denuncias");
const defesaDenunciaRouter = require("./src/routes/defesaDenuncia");
const utilsRouter = require("./src/routes/utils");
const adminRouter = require("./src/routes/admin");

const app = express();
const PORT = process.env.PORT || 3000;
const baseDir = __dirname;
const uploadsDir = path.join(baseDir, "assets", "uploads");

const publicPages = new Set([
  "index.html",
  "mapa.html",
  "perfil.html",
  "perfil-usuario.html",
  "perfil-dono.html",
  "servicos.html",
  "agendamento.html",
  "meus-agendamentos.html",
  "avaliacoes.html",
  "cadastro.html",
  "cadastro-dono.html",
  "admin.html",
  "termos.html",
  "privacidade.html",
  "favoritos.html",
  "login.html",
  "reset-senha.html",
  "verificar-email.html",
]);

fs.mkdir(uploadsDir, { recursive: true }).catch((err) => {
  console.error("Não foi possível preparar a pasta de uploads:", err);
});

app.disable("x-powered-by");
app.use(aplicarHeadersSeguranca);
app.use(cors());


const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { erro: "Muitas requisições criadas a partir deste IP. Tente novamente em 15 minutos." }
});

app.use("/api/", apiLimiter);

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: (() => {
      const minutos = Number(process.env.SESSION_MAX_MINUTES ?? 15);
      if (!Number.isInteger(minutos) || minutos < 1 || minutos > 1440) {
        throw new Error("SESSION_MAX_MINUTES deve ser um numero inteiro entre 1 e 1440.");
      }
      return minutos * 60 * 1000;
    })(),
  },
}));

app.use(passport.initialize());
app.use(passport.session());
app.use(express.json({ limit: "8mb" }));

app.use(authRouter);
app.use(profileRouter);
app.use("/api/dono", donoRouter);
app.use("/api/reset-senha", resetSenhaRouter);
app.use("/api/verificacao-email", require("./src/routes/verificacaoEmail"));
app.use("/api/lojas", lojasRouter);
app.use("/api/favoritos", favoritosRouter);
app.use("/api/agendamentos", agendamentosRouter);
app.use("/api/avaliacoes", avaliacoesRouter);
app.use("/api/denuncias", denunciasRouter);
app.use("/api/denuncias", defesaDenunciaRouter);
app.use("/api", utilsRouter);
app.use("/api/admin", adminRouter);

app.use("/assets", express.static(path.join(baseDir, "assets")));
app.get("/", (req, res, next) => {
  autorizarPagina("index.html")(req, res, () => res.sendFile(path.join(baseDir, "index.html")));
});
app.get("/parceiro-cadastrar.html", (_req, res) => res.redirect(301, "/cadastro-dono.html"));
app.get("/:page", (req, res, next) => {
  const { page } = req.params;
  if (!publicPages.has(page)) return next();
  return autorizarPagina(page)(req, res, () => res.sendFile(path.join(baseDir, page)));
});

app.use((_req, res) => {
  res.status(404).json({ error: "Recurso não encontrado." });
});

const { iniciarExpiracao } = require("./src/services/expiracao-agendamentos");
const { iniciarNotificacoes } = require("./src/services/fila-notificacoes");
let server;

async function iniciarServidor() {
  // A regra antiga de "1 reserva por horário" (garantirIndicesBanco) não é mais criada:
  // ela impedia a capacidade simultânea da agenda. A migration 20261123150000 remove o índice.
  await iniciarHealthWorker();
  server = app.listen(PORT, () => {
    const expiracao = iniciarExpiracao();
    const notificacoes = iniciarNotificacoes();
    server.once("close", () => { expiracao.parar(); notificacoes.parar(); });
    console.log(`AutoShine ativo em http://localhost:${PORT}`);
    const googleOAuthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    if (!googleOAuthConfigured) console.log("OAuth Google desativado: configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env");
  });
}

iniciarServidor().catch((err) => {
  console.error("Nao foi possivel iniciar o AutoShine:", err);
  process.exit(1);
});

module.exports = { app, get server() { return server; }, iniciarServidor };
