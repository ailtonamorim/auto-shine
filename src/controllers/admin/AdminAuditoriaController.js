const BaseController = require("../../core/BaseController");

/** Trilha de auditoria no painel admin (somente leitura). */
class AdminAuditoriaController extends BaseController {
  constructor(auditoriaService) {
    super();
    this.listar = this.acao(async (req, res) => {
      res.json(await auditoriaService.listar(req.query));
    }, { erro: "Erro ao carregar a auditoria.", log: "Erro na auditoria:" });

    this.acoes = this.acao(async (_req, res) => {
      res.json({ acoes: await auditoriaService.acoes() });
    }, { erro: "Erro ao carregar as ações da auditoria." });
  }
}

module.exports = AdminAuditoriaController;
