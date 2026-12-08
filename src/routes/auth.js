const express = require("express");
const prisma = require("../config/database");
const { googleConfig, configurarPassport } = require("../config/passport");
const verificacao = require("../utils/verificacao-email");
const { obterContaGoogle } = require("../utils/conta-google");
const { gerarTokenUsuario, gerarTokenDono } = require("../utils/tokens");
const { setAuthCookie, clearAuthCookie, autenticarUsuario, autenticarDono } = require("../middlewares/auth");
const { limitarAuth } = require("../middlewares/security");
const { UsuarioRepository, DonoRepository } = require("../repositories");
const ClienteAuthService = require("../services/ClienteAuthService");
const GoogleAuthService = require("../services/GoogleAuthService");
const AuthController = require("../controllers/AuthController");

const controller = new AuthController({
  clienteAuthService: new ClienteAuthService({ usuarios: new UsuarioRepository(prisma), donos: new DonoRepository(prisma), verificacao, gerarToken: gerarTokenUsuario }),
  googleAuthService: new GoogleAuthService({ obterContaGoogle, gerarTokenUsuario, gerarTokenDono, configurado: googleConfig.configurado }),
  verificacao,
  passport: configurarPassport(),
  cookies: { setAuthCookie, clearAuthCookie },
});

const router = express.Router();
router.get("/auth/google", controller.iniciarGoogle);
router.get("/auth/google/callback", controller.retornoGoogle);
router.get("/auth/logout", controller.sair);
router.post("/api/auth/logout", controller.sairApi);
// A aba que ainda tem o login (token) renova o cookie de acesso às páginas, que o
// logout da mesma conta em outra aba apagou.
router.post("/api/auth/sessao", autenticarUsuario, controller.renovarSessao);
router.post("/api/auth/sessao-parceiro", autenticarDono, controller.renovarSessao);
router.get("/api/auth/me", autenticarUsuario, controller.eu);
router.get("/api/auth/config", controller.configuracao);
router.post("/api/auth/signup", limitarAuth, controller.cadastrar);
router.post("/api/auth/login", limitarAuth, controller.entrar);

module.exports = router;
