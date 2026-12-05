const BaseRepository = require("../core/BaseRepository");

/** Acesso aos endereços salvos pelos clientes. */
class EnderecoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "enderecoUsuario");
  }

  /** Tira a marca de "principal" dos endereços do usuário (exceto o informado). */
  desmarcarPrincipal(usuarioId, excetoId) {
    return this.atualizarVarios(
      excetoId === undefined ? { usuarioId, principal: true } : { usuarioId, principal: true, id: { not: excetoId } },
      { principal: false },
    );
  }
}

module.exports = EnderecoRepository;
