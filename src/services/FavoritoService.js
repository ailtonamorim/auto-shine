const HttpError = require("../core/HttpError");

/** Regras das lojas favoritas do cliente. */
class FavoritoService {
  constructor({ favoritos, lojas }) {
    this.favoritos = favoritos;
    this.lojas = lojas;
  }

  /** Lojas favoritas disponíveis, na ordem em que foram favoritadas. */
  async listar(usuarioId) {
    const lojaIds = await this.favoritos.listarIdsDeLojas(usuarioId);
    const encontradas = lojaIds.length ? await this.lojas.listarDisponiveisPorIds(lojaIds) : [];
    const porId = new Map(encontradas.map((loja) => [loja.id, loja]));
    return lojaIds.map((id) => porId.get(id)).filter(Boolean);
  }

  async adicionar(usuarioId, lojaId) {
    if (!lojaId) throw new HttpError(400, "ID de loja inválido.");
    const loja = await this.lojas.buscarDisponivel(lojaId);
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    await this.favoritos.adicionar(usuarioId, lojaId);
  }

  async remover(usuarioId, lojaId) {
    if (!lojaId) throw new HttpError(400, "ID de loja inválido.");
    await this.favoritos.removerDoUsuario(usuarioId, lojaId);
  }
}

module.exports = FavoritoService;
