const express = require("express");
const prisma = require("../config/database");
const verificacao = require("../utils/verificacao-email");
const { limitarVerificacao } = require("../middlewares/security");
const { UsuarioRepository, DonoRepository } = require("../repositories");
const VerificacaoEmailService = require("../services/VerificacaoEmailService");
const VerificacaoEmailController = require("../controllers/VerificacaoEmailController");

const controller = new VerificacaoEmailController(new VerificacaoEmailService({
  contas: { usuario: new UsuarioRepository(prisma), dono: new DonoRepository(prisma) },
  verificacao,
}));

const router = express.Router();
router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
router.post("/solicitar", limitarVerificacao, controller.solicitar);
router.post("/confirmar", limitarVerificacao, controller.confirmar);
router.post("/vincular", limitarVerificacao, controller.vincular);

module.exports = router;
