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

  /** Cria a notificação; use dentro da transação da ação que a originou. */
  notificarLoja({ lojaId, titulo, mensagem, tipo, referenciaId = null }, db) {
    return this.criar({ lojaId, titulo, mensagem, tipo, referenciaId }, {}, db);
  }
}

module.exports = NotificacaoRepository;
