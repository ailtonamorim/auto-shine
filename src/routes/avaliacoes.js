const express = require("express");
const prisma = require("../config/database");
const { autenticarUsuario } = require("../middlewares/auth");
const { AvaliacaoRepository, LojaRepository, AgendamentoRepository, NotificacaoRepository, DenunciaRepository } = require("../repositories");
const AvaliacaoService = require("../services/AvaliacaoService");
const AvaliacaoController = require("../controllers/AvaliacaoController");

const controller = new AvaliacaoController(new AvaliacaoService({
  avaliacoes: new AvaliacaoRepository(prisma),
  lojas: new LojaRepository(prisma),
  agendamentos: new AgendamentoRepository(prisma),
  notificacoes: new NotificacaoRepository(prisma),
  denuncias: new DenunciaRepository(prisma),
}));

const router = express.Router();
router.get("/loja/:lojaId", controller.listarDaLoja);
router.post("/", autenticarUsuario, controller.criar);

module.exports = router;
