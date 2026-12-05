const BaseRepository = require("../core/BaseRepository");

/** Acesso às lojas favoritas de cada cliente. */
class FavoritoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "favorito");
  }

  /** Ids das lojas favoritas (não bloqueadas), da mais recente para a mais antiga. */
  async listarIdsDeLojas(usuarioId) {
    const favoritos = await this.prisma.$queryRaw`
      SELECT f."lojaId"
      FROM "Favorito" f
      INNER JOIN "Loja" l ON l."id" = f."lojaId"
      WHERE f."usuarioId" = ${usuarioId}
        AND l."bloqueado" = false
      ORDER BY f."createdAt" DESC
    `;
    return favoritos.map((item) => item.lojaId);
  }

  adicionar(usuarioId, lojaId) {
    return this.tabela().upsert({
      where: { usuarioId_lojaId: { usuarioId, lojaId } },
      create: { usuarioId, lojaId },
      update: {},
    });
  }

  removerDoUsuario(usuarioId, lojaId) {
    return this.prisma.$executeRaw`
      DELETE FROM "Favorito"
      WHERE "usuarioId" = ${usuarioId}
        AND "lojaId" = ${lojaId}
    `;
  }
}

module.exports = FavoritoRepository;
