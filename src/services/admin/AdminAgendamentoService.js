const { erro, motivoObrigatorio, diferencas } = require("../../utils/agendamento-edicao");
const { validarOperacao, comRegras } = require("../../utils/agendamento-regras");

const STATUS_PERMITIDOS = ["confirmado", "finalizado", "cancelado"];
const listagemInclude = {
  usuario: { select: { id: true, nome: true, email: true } },
  loja: { select: { id: true, nome: true } },
  servico: { select: { id: true, nome: true, preco: true } },
  alteracoes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
};

/** Agendamentos vistos e corrigidos pelo admin (sempre com motivo e histórico). */
class AdminAgendamentoService {
  constructor({ agendamentos, comAgendaBloqueada, enfileirarNotificacoes, sincronizarExpirados }) {
    this.agendamentos = agendamentos;
    this.comAgendaBloqueada = comAgendaBloqueada;
    this.enfileirarNotificacoes = enfileirarNotificacoes;
    this.sincronizarExpirados = sincronizarExpirados;
  }

  /** Últimos 300 agendamentos, já com reservas vencidas marcadas como expiradas. */
  async listar() {
    const carregar = () => this.agendamentos.listar({ include: listagemInclude, orderBy: { createdAt: "desc" }, take: 300 });
    let agendamentos = await carregar();
    if (await this.sincronizarExpirados(agendamentos)) agendamentos = await carregar();
    return agendamentos.map((ag) => comRegras(ag, "admin"));
  }

  /** Confirma, finaliza ou cancela. Reservas encerradas não podem ser reabertas. */
  async alterarStatus(id, admin, corpo = {}) {
    const status = String(corpo?.status || "").trim().toLowerCase();
    if (!Number.isSafeInteger(id) || id < 1 || !STATUS_PERMITIDOS.includes(status)) {
      throw erro(400, "Status ou agendamento inválido. Reservas encerradas não podem ser reabertas.");
    }
    const motivo = motivoObrigatorio(corpo.motivo);
    const anterior = await this.agendamentos.buscarPorId(id);
    if (!anterior) throw erro(404, "Agendamento não encontrado.");
    const agendamento = await this.comAgendaBloqueada(anterior.lojaId, async (tx) => {
      const ag = await this.agendamentos.buscarPorId(id, { include: { loja: true } }, tx);
      if (!ag) throw erro(404, "Agendamento não encontrado.");
      if (!Number.isInteger(corpo.revisao) || corpo.revisao !== ag.revisao) {
        throw Object.assign(erro(409, "Este agendamento foi atualizado. Atualize a lista antes de continuar."), { code: "REVISAO_DESATUALIZADA" });
      }
      const now = new Date();
      const regra = validarOperacao(ag, { tipo: "admin", acao: status === "cancelado" ? "cancelar" : "status", dados: { status }, excecaoPrazo: corpo.excecaoPrazo, now });
      const result = await this.agendamentos.atualizarVarios({ id, revisao: ag.revisao, status: ag.status }, { status, revisao: { increment: 1 } }, tx);
      if (result.count !== 1) throw erro(409, "O agendamento mudou. Atualize a lista.");
      const { anterior: antes, atual } = diferencas(ag, { status });
      const autorNome = String(admin?.login || admin?.nome || "Administrador");
      const motivoFinal = regra.excecaoUsada ? `[Exceção de prazo: ${regra.antecedenciaMinutos} min] ${motivo}` : motivo;
      await this.agendamentos.registrarAlteracao({
        agendamentoId: id, autorTipo: "admin", autorNome, motivo: motivoFinal,
        anterior: antes, atual, vistoClienteEm: null, vistoParceiroEm: null,
      }, tx);
      await this.enfileirarNotificacoes(tx, { agendamentoId: id, autorTipo: "admin", autorNome, motivo: motivoFinal, anterior: antes, atual, now });
      return this.agendamentos.buscarPorId(id, {}, tx);
    });
    return comRegras(agendamento, "admin");
  }
}

module.exports = AdminAgendamentoService;
