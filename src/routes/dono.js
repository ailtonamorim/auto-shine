const express = require("express");
const prisma = require("../config/database");
const verificacao = require("../utils/verificacao-email");
const { consultarCnpjBrasilApi } = require("../utils/geocode");
const { gerarTokenDono } = require("../utils/tokens");
const { setAuthCookie, autenticarDono } = require("../middlewares/auth");
const { limitarAuth } = require("../middlewares/security");
const { criarRepositorios } = require("../repositories");
const ParceiroService = require("../services/ParceiroService");
const ParceiroController = require("../controllers/ParceiroController");

const repos = criarRepositorios(prisma);
const controller = new ParceiroController({
  parceiroService: new ParceiroService({ ...repos, verificacao, consultarCnpj: consultarCnpjBrasilApi, gerarToken: gerarTokenDono }),
  verificacao,
  cookies: { setAuthCookie },
});

const router = express.Router();
router.post("/cadastro", limitarAuth, controller.cadastrar);
router.post("/login", limitarAuth, controller.entrar);
router.get("/me", autenticarDono, controller.perfil);
router.put("/me", autenticarDono, controller.atualizarPerfil);
router.get("/notificacoes", autenticarDono, controller.notificacoes);
router.patch("/notificacoes/:id/lida", autenticarDono, controller.marcarNotificacaoLida);
router.get("/denuncias", autenticarDono, controller.denuncias);

module.exports = router;
