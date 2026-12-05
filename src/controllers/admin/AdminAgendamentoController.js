const BaseController = require("../../core/BaseController");

/** Agendamentos no painel admin. */
class AdminAgendamentoController extends BaseController {
  constructor(agendamentoService) {
    super();

    this.listar = this.acao(async (_req, res) => {
      res.set("Cache-Control", "no-store");
      res.json({ agendamentos: await agendamentoService.listar() });
    }, { statusDoErro: true, erro: "Erro ao carregar agendamentos." });

    this.alterarStatus = this.acao(async (req, res) => {
      res.json({ agendamento: await agendamentoService.alterarStatus(Number(req.params.id), req.admin, req.body) });
    }, { tratar: (err) => (err?.status ? [err.status, { error: err.message, code: err.code }] : undefined), erro: "Erro ao atualizar agendamento." });

    // O registro e o histórico devem ser preservados.
    this.excluir = (_req, res) => res.status(405).json({ error: "Use Cancelar agendamento com motivo. O registro e o histórico devem ser preservados." });
  }
}

module.exports = AdminAgendamentoController;
