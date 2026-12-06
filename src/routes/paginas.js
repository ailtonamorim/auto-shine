const path = require("path");
const express = require("express");
const paths = require("../config/paths");
const { autorizarPagina } = require("../middlewares/auth");
const { idInicializacao } = require("../utils/tokens");

/** Páginas HTML servidas pelo site; cada uma passa pela regra de acesso do papel logado. */
const PAGINAS = new Set([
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

// O navegador compara este valor com o "boot" do token guardado e descarta logins
// de antes do último reinício do servidor (ver AutoShineSessao em menu-perfil.js).
// Não é segredo: só identifica a inicialização; não serve para criar tokens.
function marcarInicializacao(res) {
  res.cookie("autoshine_inicio", idInicializacao, { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
}

const enviarPagina = (pagina) => (req, res) =>
  autorizarPagina(pagina)(req, res, () => {
    marcarInicializacao(res);
    res.sendFile(path.join(paths.publico, pagina));
  });

const router = express.Router();
router.use("/assets", express.static(paths.assets));
router.get("/", enviarPagina("index.html"));
router.get("/parceiro-cadastrar.html", (_req, res) => res.redirect(301, "/cadastro-dono.html"));
router.get("/:page", (req, res, next) => {
  const { page } = req.params;
  if (!PAGINAS.has(page)) return next();
  return enviarPagina(page)(req, res);
});

module.exports = router;
