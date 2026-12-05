const express = require("express");
const prisma = require("../config/database");
const email = require("../config/email");
const { solicitarVerificacao } = require("../utils/verificacao-email");
const { limitarReset } = require("../middlewares/security");
const { UsuarioRepository, DonoRepository } = require("../repositories");
const RecuperacaoSenhaService = require("../services/RecuperacaoSenhaService");
const RecuperacaoSenhaController = require("../controllers/RecuperacaoSenhaController");

const controller = new RecuperacaoSenhaController(new RecuperacaoSenhaService({
  contas: { usuario: new UsuarioRepository(prisma), dono: new DonoRepository(prisma) },
  email,
  solicitarVerificacao,
}));

const router = express.Router();
router.post("/solicitar", limitarReset, controller.solicitar);
router.post("/confirmar", limitarReset, controller.confirmar);

module.exports = router;
