const BaseController = require("../core/BaseController");

class AvaliacaoController extends BaseController {
  constructor(avaliacaoService) {
    super();
    this.service = avaliacaoService;

    this.listarDaLoja = this.acao(async (req, res) => {
      res.json({ avaliacoes: await this.service.listarDaLoja(Number(req.params.lojaId)) });
    }, { erro: "Erro ao buscar avaliações." });

    this.criar = this.acao(async (req, res) => {
      const avaliacao = await this.service.criar(req.usuario.id, req.body);
      res.status(201).json({ avaliacao });
    }, { erro: "Erro ao criar avaliação.", log: true });
  }
}

module.exports = AvaliacaoController;
