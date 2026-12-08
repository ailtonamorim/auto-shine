const express = require("express");
const prisma = require("../config/database");
const { autenticarDono } = require("../middlewares/auth");
const { montarDisponibilidadeLoja } = require("../utils/agenda");
const { comAgendaBloqueada } = require("../utils/agenda-transacao");
const { deletarLojaComRelacionados } = require("../utils/loja");
const { criarRepositorios } = require("../repositories");
const { consultarCnpjBrasilApi } = require("../utils/geocode");
const LojaService = require("../services/LojaService");
const LojaController = require("../controllers/LojaController");

const controller = new LojaController(new LojaService({
  ...criarRepositorios(prisma),
  agenda: { montarDisponibilidadeLoja, comAgendaBloqueada },
  excluirLoja: deletarLojaComRelacionados,
  consultarCnpj: consultarCnpjBrasilApi,
}));

const router = express.Router();
router.get("/", controller.listar);
router.get("/minhas", autenticarDono, controller.minhas);
router.get("/:id", controller.detalhar);
router.get("/:id/disponibilidade", controller.disponibilidade);
router.post("/", autenticarDono, controller.criar);
router.put("/:id", autenticarDono, controller.atualizar);
router.delete("/:id", autenticarDono, controller.excluir);
router.post("/:lojaId/servicos", autenticarDono, controller.criarServico);
router.put("/:lojaId/servicos/:id", autenticarDono, controller.atualizarServico);
router.delete("/:lojaId/servicos/:id", autenticarDono, controller.excluirServico);

module.exports = router;
