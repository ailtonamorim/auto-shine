const BaseRepository = require("../core/BaseRepository");

/** Acesso às denúncias e às defesas enviadas pelos parceiros. */
class DenunciaRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "denuncia");
  }

  /** Denúncia de loja que pertence ao parceiro informado. */
  buscarDeLojaDoDono(id, donoId, select) {
    return this.buscarPrimeiro({ id, tipo: "loja", loja: { donoId } }, { select });
  }

  listarDoDono(donoId) {
    return this.listar({
      where: { tipo: "loja", loja: { donoId } },
      include: {
        loja: { select: { id: true, nome: true } },
        usuario: { select: { id: true, nome: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  }
}

module.exports = DenunciaRepository;
