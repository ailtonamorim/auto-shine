const express = require("express");
const prisma = require("../config/database");
const paths = require("../config/paths");
const { autenticarUsuario, autenticarDono } = require("../middlewares/auth");
const { receberAnexos } = require("../middlewares/upload-anexos");
const { criarRepositorios } = require("../repositories");
const DenunciaService = require("../services/DenunciaService");
const DefesaDenunciaService = require("../services/DefesaDenunciaService");
const DenunciaController = require("../controllers/DenunciaController");

const repos = criarRepositorios(prisma);
const controller = new DenunciaController({
  denunciaService: new DenunciaService(repos),
  defesaService: new DefesaDenunciaService({ ...repos, pastaUploads: paths.uploadsDenuncias }),
});

const router = express.Router();
router.post("/", autenticarUsuario, controller.criar);
router.post("/:id/responder", autenticarDono, receberAnexos, controller.responder);
router.get("/:id/anexos/:filename", autenticarDono, controller.anexoDoParceiro);

module.exports = router;
