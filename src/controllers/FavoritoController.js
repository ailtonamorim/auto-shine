const BaseController = require("../core/BaseController");

class FavoritoController extends BaseController {
  constructor(favoritoService) {
    super();
    this.service = favoritoService;

    this.listar = this.acao(async (req, res) => {
      res.json({ lojas: await this.service.listar(req.usuario.id) });
    }, { erro: "Erro ao buscar favoritos.", log: true });

    this.adicionar = this.acao(async (req, res) => {
      const lojaId = Number(req.params.lojaId);
      await this.service.adicionar(req.usuario.id, lojaId);
      res.status(201).json({ favoritado: true, lojaId });
    }, { erro: "Erro ao favoritar loja.", log: true });

    this.remover = this.acao(async (req, res) => {
      const lojaId = Number(req.params.lojaId);
      await this.service.remover(req.usuario.id, lojaId);
      res.json({ favoritado: false, lojaId });
    }, { erro: "Erro ao remover favorito.", log: true });
  }
}

module.exports = FavoritoController;
