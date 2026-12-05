const BaseRepository = require("../core/BaseRepository");

/** Acesso às avaliações das lojas. */
class AvaliacaoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "avaliacao");
  }

  listarVisiveisDaLoja(lojaId) {
    return this.listar({ where: { lojaId, bloqueado: false }, orderBy: { createdAt: "desc" } });
  }

  buscarDoUsuarioNaLoja(lojaId, usuarioId) {
    return this.buscarPrimeiro({ lojaId, usuarioId }, { select: { id: true } });
  }
}

module.exports = AvaliacaoRepository;
