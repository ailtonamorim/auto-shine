const BaseRepository = require("../core/BaseRepository");

/** Acesso às notificações exibidas no painel do parceiro. */
class NotificacaoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "notificacao");
  }

  listarDoDono(donoId) {
    const where = { loja: { donoId } };
    return Promise.all([
      this.listar({ where, orderBy: { createdAt: "desc" }, take: 100 }),
      this.contar({ ...where, lida: false }),
    ]);
  }

  marcarLidaDoDono(id, donoId) {
    return this.atualizarVarios({ id, loja: { donoId } }, { lida: true });
  }

  /**
   * Põe um e-mail na fila de notificações (notificacao_fila), o mesmo caminho dos e-mails de agendamento.
   * A chave de idempotência evita e-mail repetido se a ação for refeita.
   */
  enfileirarEmail({ eventoId, tipo, destinatarioEmail, destinatarioTipo, payload }, db = this.prisma) {
    return db.notificacaoFila.createMany({
      data: [{ eventoId, chaveIdempotencia: `${eventoId}:${destinatarioTipo}`, tipo, destinatarioEmail, destinatarioTipo, payload, status: "PENDENTE", proximaTentativaEm: new Date() }],
      skipDuplicates: true,
    });
  }

  /** Cria a notificação; use dentro da transação da ação que a originou. */
  notificarLoja({ lojaId, titulo, mensagem, tipo, referenciaId = null }, db) {
    return this.criar({ lojaId, titulo, mensagem, tipo, referenciaId }, {}, db);
  }
}

module.exports = NotificacaoRepository;
