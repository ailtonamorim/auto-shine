const express = require("express");
const prisma = require("../config/database");
const { autenticarUsuario } = require("../middlewares/auth");
const { FavoritoRepository, LojaRepository } = require("../repositories");
const FavoritoService = require("../services/FavoritoService");
const FavoritoController = require("../controllers/FavoritoController");

const controller = new FavoritoController(new FavoritoService({
  favoritos: new FavoritoRepository(prisma),
  lojas: new LojaRepository(prisma),
}));

const router = express.Router();
router.get("/", autenticarUsuario, controller.listar);
router.post("/:lojaId", autenticarUsuario, controller.adicionar);
router.delete("/:lojaId", autenticarUsuario, controller.remover);

module.exports = router;
