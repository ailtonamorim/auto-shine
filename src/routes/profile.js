const express = require("express");
const prisma = require("../config/database");
const { salvarImagemUpload } = require("../utils/imagem");
const { autenticarUsuario } = require("../middlewares/auth");
const { limitarAuth } = require("../middlewares/security");
const { UsuarioRepository, EnderecoRepository } = require("../repositories");
const PerfilService = require("../services/PerfilService");
const PerfilController = require("../controllers/PerfilController");

const controller = new PerfilController(new PerfilService({
  usuarios: new UsuarioRepository(prisma),
  enderecos: new EnderecoRepository(prisma),
  salvarImagem: salvarImagemUpload,
}));

const router = express.Router();
router.get("/api/profile", autenticarUsuario, controller.carregar);
router.put("/api/profile", autenticarUsuario, controller.atualizarDados);
router.post("/api/profile/avatar", autenticarUsuario, controller.trocarFoto);
router.delete("/api/profile/avatar", autenticarUsuario, controller.removerFoto);
router.post("/api/profile/password", limitarAuth, autenticarUsuario, controller.trocarSenha);
router.post("/api/profile/address", autenticarUsuario, controller.adicionarEndereco);
router.put("/api/profile/address/:id", autenticarUsuario, controller.atualizarEndereco);
router.delete("/api/profile/address/:id", autenticarUsuario, controller.removerEndereco);

module.exports = router;
