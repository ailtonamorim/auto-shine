const BaseController = require("../core/BaseController");

/**
 * Agendamentos (/api/agendamentos). As rotas do cliente e do parceiro usam as mesmas
 * ações, criadas para cada `tipo` ("cliente" ou "parceiro").
 */
class AgendamentoController extends BaseController {
  constructor(agendamentoService) {
    super();
    this.service = agendamentoService;
  }

  /** Erros da agenda: travas do banco (P2028/P2034) viram 503; regras de negócio levam status e code. */
  static tratarErro(err) {
    if (["P2028", "P2034"].includes(err?.code)) return [503, { error: "A agenda está ocupada. Atualize os horários e tente novamente." }];
    if (err?.status) return [err.status, { error: err.message, code: err.code }];
    console.error("Erro em agendamentos:", err);
    return [500, { error: "Não foi possível concluir a operação. Tente novamente." }];
  }

  /** Quem está agindo, a partir da sessão autenticada. */
  static ator(req) {
    return { usuario: req.usuario, dono: req.dono };
  }

  executar(fn) {
    return this.acao(fn, { tratar: AgendamentoController.tratarErro });
  }

  criar() {
    return this.executar(async (req, res) => {
      res.status(201).json({ agendamento: await this.service.criar(req.usuario, req.body) });
    });
  }

  listar(tipo) {
    return this.executar(async (req, res) => {
      const agendamentos = await this.service.listar(tipo, AgendamentoController.ator(req));
      res.set("Cache-Control", "no-store");
      res.json({ agendamentos });
    });
  }

  disponibilidade(tipo) {
    return this.executar(async (req, res) => {
      res.set("Cache-Control", "no-store");
      res.json(await this.service.disponibilidadeParaReagendar(req.params.id, tipo, AgendamentoController.ator(req), req.query.data));
    });
  }

  definirDuracao() {
    return this.executar(async (req, res) => {
      res.json({ agendamento: await this.service.definirDuracao(req.params.id, AgendamentoController.ator(req), req.body) });
    });
  }

  editar(tipo) {
    return this.executar(async (req, res) => {
      res.json({ agendamento: await this.service.editar(req.params.id, tipo, AgendamentoController.ator(req), req.body) });
    });
  }

  cancelar(tipo) {
    return this.executar(async (req, res) => {
      res.json({ agendamento: await this.service.cancelar(req.params.id, tipo, AgendamentoController.ator(req), req.body) });
    });
  }

  alterarStatus() {
    return this.executar(async (req, res) => {
      res.json({ agendamento: await this.service.alterarStatus(req.params.id, AgendamentoController.ator(req), req.body) });
    });
  }

  finalizarComCodigo() {
    return this.executar(async (req, res) => {
      res.json({ agendamento: await this.service.finalizarComCodigo(AgendamentoController.ator(req), req.body?.codigo) });
    });
  }

  marcarLidas(tipo) {
    return this.executar(async (req, res) => {
      await this.service.marcarAlteracoesLidas(req.params.id, tipo, AgendamentoController.ator(req), req.body.ids);
      res.json({ ok: true });
    });
  }

  /** O parceiro cancela com histórico; não apaga a reserva nem avaliações/denúncias vinculadas. */
  static exclusaoNaoPermitida(_req, res) {
    res.status(405).json({ error: "Use Cancelar agendamento e informe o motivo. O histórico deve ser preservado." });
  }
}

module.exports = AgendamentoController;
