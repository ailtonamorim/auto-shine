const express = require("express");
const prisma = require("../config/database");
const { autenticarUsuario, autenticarDono } = require("../middlewares/auth");
const { limitarValidacoes } = require("../middlewares/security");
const { comAgendaBloqueada } = require("../utils/agenda-transacao");
const { enfileirarNotificacoes } = require("../services/notificacoes");
const { sincronizarExpirados } = require("../services/expiracao-agendamentos");
const { criarRepositorios } = require("../repositories");
const AgendamentoService = require("../services/AgendamentoService");
const AgendamentoController = require("../controllers/AgendamentoController");

const controller = new AgendamentoController(new AgendamentoService({
  ...criarRepositorios(prisma),
  comAgendaBloqueada,
  enfileirarNotificacoes,
  sincronizarExpirados,
}));

const router = express.Router();
// Cliente
router.post("/", autenticarUsuario, controller.criar());
router.get("/me", autenticarUsuario, controller.listar("cliente"));
router.get("/:id/disponibilidade", autenticarUsuario, controller.disponibilidade("cliente"));
router.put("/:id", autenticarUsuario, controller.editar("cliente"));
router.put("/:id/cancelar", autenticarUsuario, controller.cancelar("cliente"));
router.put("/:id/alteracoes/lidas", autenticarUsuario, controller.marcarLidas("cliente"));
// Parceiro
router.get("/dono", autenticarDono, controller.listar("parceiro"));
router.post("/dono/retirada", autenticarDono, limitarValidacoes, controller.finalizarComCodigo());
router.get("/:id/dono/disponibilidade", autenticarDono, controller.disponibilidade("parceiro"));
router.put("/:id/dono/duracao", autenticarDono, controller.definirDuracao());
router.put("/:id/dono", autenticarDono, controller.editar("parceiro"));
router.put("/:id/dono/cancelar", autenticarDono, controller.cancelar("parceiro"));
router.put("/:id/status", autenticarDono, controller.alterarStatus());
router.put("/:id/dono/alteracoes/lidas", autenticarDono, controller.marcarLidas("parceiro"));
router.delete("/:id", autenticarDono, AgendamentoController.exclusaoNaoPermitida);

module.exports = router;
