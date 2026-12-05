const path = require("path");
const BaseController = require("../core/BaseController");

/** Denúncias do cliente e defesa do parceiro. */
class DenunciaController extends BaseController {
  constructor({ denunciaService, defesaService }) {
    super();
    this.denuncias = denunciaService;
    this.defesas = defesaService;

    this.criar = this.acao(async (req, res) => {
      const denuncia = await this.denuncias.criar(req.usuario.id, req.body);
      res.status(201).json({ denuncia });
    }, { erro: "Erro ao criar denúncia.", log: "Erro ao criar denúncia:" });

    this.responder = this.acao(async (req, res) => {
      const respostaLoja = String(req.body?.respostaLoja || "").trim();
      const denuncia = await this.defesas.responder(req.dono.donoId, Number(req.params.id), respostaLoja, req.files || []);
      res.status(200).json({ denuncia, message: "Defesa enviada para análise." });
    }, { erro: "Não foi possível enviar a defesa. Tente novamente.", log: "Erro ao receber defesa da denúncia:" });

    this.anexoDoParceiro = this.acao(async (req, res) => {
      const filename = path.basename(req.params.filename);
      res.sendFile(await this.defesas.caminhoAnexo(Number(req.params.id), filename, req.params.filename, req.dono.donoId));
    }, { erro: "Não foi possível carregar o anexo.", log: "Erro ao carregar anexo da defesa:" });
  }
}

module.exports = DenunciaController;
