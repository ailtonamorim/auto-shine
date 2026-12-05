const BaseController = require("../../core/BaseController");

/** Lojas no painel admin. */
class AdminLojaController extends BaseController {
  constructor(lojaService) {
    super();
    const id = (req) => Number(req.params.id);

    this.listar = async (req, res) => {
      let filtros;
      try {
        filtros = lojaService.filtros(req.query);
      } catch (err) {
        return this.tratarErro(res, err);
      }
      try {
        res.json(await lojaService.listar(filtros));
      } catch {
        res.status(500).json({ error: "Erro interno." });
      }
    };

    this.favoritadas = this.acao(async (_req, res) => {
      res.json(await lojaService.favoritadas());
    }, { erro: "Erro ao carregar lojas favoritadas." });

    this.detalhar = this.acao(async (req, res) => {
      res.json({ loja: await lojaService.detalhar(id(req)) });
    }, { erro: "Erro ao carregar loja." });

    this.atualizar = this.acao(async (req, res) => {
      res.json({ loja: await lojaService.atualizar(id(req), req.body || {}) });
    }, { statusDoErro: true, exporMensagem: true, erro: "Erro ao atualizar loja pelo admin." });

    this.bloquear = this.acao(async (req, res) => {
      res.json({ loja: await lojaService.definirBloqueio(id(req), true) });
    }, { erro: "Erro ao bloquear loja." });

    this.desbloquear = this.acao(async (req, res) => {
      res.json({ loja: await lojaService.definirBloqueio(id(req), false) });
    }, { erro: "Erro ao desbloquear loja." });

    this.aprovar = this.acao(async (req, res) => {
      res.json({ loja: await lojaService.aprovar(id(req)) });
    }, { erro: "Erro ao aprovar loja." });

    this.inativar = this.acao(async (req, res) => {
      res.json(await lojaService.inativar(id(req)));
    }, {
      tratar: (err) => (err?.code === "P2025" ? [404, { error: "Loja não encontrada." }] : undefined),
      erro: "Erro ao inativar loja.",
      log: "Erro ao inativar loja pelo admin:",
    });
  }
}

module.exports = AdminLojaController;
