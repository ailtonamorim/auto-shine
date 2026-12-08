const fs = require("fs/promises");
const express = require("express");
const session = require("express-session");
const paths = require("./config/paths");
const { duracaoSessaoMs } = require("./config/env");
const { configurarPassport } = require("./config/passport");
const { aplicarHeadersSeguranca } = require("./middlewares/security");
const { criarAuditoria } = require("./middlewares/auditoria");

/**
 * Monta a aplicação Express: middlewares globais, API e páginas.
 * As rotas são carregadas aqui (e não no topo do arquivo) porque dependem
 * das variáveis de ambiente já validadas pelo server.js.
 */
function criarApp({ auditoria } = {}) {
  const app = express();
  const passport = configurarPassport();

  fs.mkdir(paths.uploadsImagens, { recursive: true }).catch((err) => {
    console.error("Não foi possível preparar a pasta de uploads:", err);
  });

  app.disable("x-powered-by");
  // No Render o app fica atrás de um proxy HTTPS. Sem isso o Express acha que a conexão
  // é HTTP e não grava o cookie "secure" da sessão (que guarda o fluxo do login Google).
  app.set("trust proxy", 1);
  app.use(aplicarHeadersSeguranca);
  app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: duracaoSessaoMs(),
    },
  }));
  app.use(passport.initialize());
  app.use(passport.session());
  app.use(express.json({ limit: "8mb" }));
  // Palavras obscenas ou ofensivas não entram em nenhum texto digitado por cliente ou parceiro.
  app.use(require("./middlewares/texto-improprio").bloquearTextoImproprio);
  // Trilha de auditoria: registra as ações de clientes, parceiros e admin depois de cada resposta.
  app.use(criarAuditoria({ auditoria: auditoria || new (require("./repositories/AuditoriaRepository"))(require("./config/database")) }));

  // API
  app.use(require("./routes/auth"));
  app.use(require("./routes/profile"));
  app.use("/api/dono", require("./routes/dono"));
  app.use("/api/reset-senha", require("./routes/resetSenha"));
  app.use("/api/verificacao-email", require("./routes/verificacaoEmail"));
  app.use("/api/lojas", require("./routes/lojas"));
  app.use("/api/favoritos", require("./routes/favoritos"));
  app.use("/api/agendamentos", require("./routes/agendamentos"));
  app.use("/api/avaliacoes", require("./routes/avaliacoes"));
  app.use("/api/denuncias", require("./routes/denuncias"));
  app.use("/api", require("./routes/utils"));
  app.use("/api/admin", require("./routes/admin"));

  // Páginas (views) e arquivos estáticos
  app.use(require("./routes/paginas"));

  app.use((_req, res) => {
    res.status(404).json({ error: "Recurso não encontrado." });
  });

  return app;
}

module.exports = { criarApp };
