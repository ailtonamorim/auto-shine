const express = require("express");
const geocode = require("../utils/geocode");
const imagem = require("../utils/imagem");
const { autenticarUpload } = require("../middlewares/auth");
const { limitarValidacoes, limitarUploads } = require("../middlewares/security");
const ValidacaoService = require("../services/ValidacaoService");
const ImagemService = require("../services/ImagemService");
const ValidacaoController = require("../controllers/ValidacaoController");

const controller = new ValidacaoController({
  validacaoService: new ValidacaoService({
    consultarCpf: geocode.consultarCpfSerpro,
    consultarCnpj: geocode.consultarCnpjBrasilApi,
    geocodificar: geocode.consultarGeocodingNominatim,
    geocodificarReverso: geocode.consultarReverseGeocodingNominatim,
    consultarCep: geocode.consultarCep,
  }),
  imagemService: new ImagemService({
    preparar: imagem.prepararImagemUpload,
    moderar: imagem.moderarImagemUpload,
    salvar: imagem.salvarImagemUpload,
  }),
});

const router = express.Router();
router.get("/validacoes/cpf/:cpf", limitarValidacoes, controller.cpf);
router.get("/validacoes/cnpj/:cnpj", limitarValidacoes, controller.cnpj);
router.get("/validacoes/cep/:cep", limitarValidacoes, controller.cep);
router.get("/geocode", limitarValidacoes, controller.geocode);
router.get("/geocode/reverso", limitarValidacoes, controller.geocodeReverso);
router.post("/moderacao/imagem", limitarUploads, autenticarUpload, controller.moderarImagem);
router.post("/uploads/imagem", limitarUploads, autenticarUpload, controller.enviarImagem);

module.exports = router;
