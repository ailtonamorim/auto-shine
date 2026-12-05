const BaseController = require("../../core/BaseController");

/** Login do admin e dashboard. */
class AdminController extends BaseController {
  constructor({ authService, dashboardService, cookies }) {
    super();

    this.entrar = this.acao(async (req, res) => {
      const token = authService.entrar(req.body || {});
      cookies.setAuthCookie(res, token);
      res.json({ token });
    });

    this.dashboard = this.acao(async (req, res) => {
      res.json(await dashboardService.gerar(req.query));
    }, { erro: "Erro ao carregar dashboard admin." });
  }
}

module.exports = AdminController;
