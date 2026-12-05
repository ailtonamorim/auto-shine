const BaseRepository = require("../core/BaseRepository");

/** Relações carregadas nas telas de agendamento do cliente e do parceiro. */
const detalhes = {
  loja: { select: { id: true, nome: true, endereco: true, agendaDias: true, agendaHorarios: true, capacidadeSimultanea: true, agendaFechamento: true, agendaBloqueios: true, formasPagamento: true } },
  servico: { select: { id: true, nome: true, preco: true, duracao: true } },
  usuario: { select: { nome: true, email: true } },
  avaliacao: { select: { id: true } },
  alteracoes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
};

/** Acesso aos agendamentos e ao histórico de alterações. */
class AgendamentoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "agendamento");
  }

  static get detalhes() {
    return detalhes;
  }

  /** Busca respeitando o dono do recurso (`acesso` vem do service). */
  buscarComLoja(id, acesso, db) {
    return this.buscarPrimeiro({ id, ...acesso }, { include: { loja: true } }, db);
  }

  /** Agendamento pelo código de retirada, dentro do acesso de quem consulta. */
  buscarPorCodigo(codigoRetirada, acesso) {
    return this.buscarPrimeiro({ codigoRetirada, ...acesso }, { include: { loja: true } });
  }

  buscarComDetalhes(id, db) {
    return this.buscarPorId(id, { include: detalhes }, db);
  }

  listarComDetalhes(where) {
    return this.listar({ where, include: detalhes, orderBy: { createdAt: "desc" } });
  }

  criarComDetalhes(data, db) {
    return this.criar(data, { include: detalhes }, db);
  }

  registrarAlteracao(data, db) {
    return (db || this.prisma).alteracaoAgendamento.create({ data });
  }

  marcarAlteracoesVistas(where, data) {
    return this.prisma.alteracaoAgendamento.updateMany({ where, data });
  }
}

module.exports = AgendamentoRepository;
