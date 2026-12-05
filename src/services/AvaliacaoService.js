const HttpError = require("../core/HttpError");
const { fotoAvaliacaoValida } = require("../utils/validators");

/** Regras das avaliações feitas pelos clientes. */
class AvaliacaoService {
  constructor({ avaliacoes, lojas, agendamentos }) {
    this.avaliacoes = avaliacoes;
    this.lojas = lojas;
    this.agendamentos = agendamentos;
  }

  async listarDaLoja(lojaId) {
    const loja = await this.lojas.buscarDisponivel(lojaId, { select: { id: true } });
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    return this.avaliacoes.listarVisiveisDaLoja(lojaId);
  }

  /** O cliente só avalia uma vez cada loja e depois de um atendimento finalizado nela. */
  async criar(usuarioId, { lojaId, nota, comentario, fotoUrl, nomeCliente }) {
    if (!lojaId || !nota) throw new HttpError(400, "Loja e nota são obrigatórios.");
    if (Number(nota) < 1 || Number(nota) > 5) throw new HttpError(400, "Nota deve ser entre 1 e 5.");
    if (String(comentario || "").trim().length < 8) throw new HttpError(400, "Comentário deve ter pelo menos 8 caracteres.");
    if (!fotoAvaliacaoValida(fotoUrl)) throw new HttpError(400, "Foto deve ser uma URL http/https ou imagem PNG, JPG ou WEBP de ate 2 MB.");
    const loja = await this.lojas.buscarDisponivel(Number(lojaId), { select: { id: true } });
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    const existente = await this.avaliacoes.buscarDoUsuarioNaLoja(Number(lojaId), usuarioId);
    if (existente) throw new HttpError(409, "Voce ja avaliou este estabelecimento.");
    const agendamentoFinalizado = await this.agendamentos.buscarPrimeiro(
      { lojaId: Number(lojaId), usuarioId, status: "finalizado", avaliacao: null },
      { orderBy: { createdAt: "desc" }, select: { id: true } },
    );
    if (!agendamentoFinalizado) throw new HttpError(403, "Voce so pode avaliar depois de ter um agendamento finalizado nesta loja.");
    return this.avaliacoes.criar({
      lojaId: Number(lojaId),
      nota: Number(nota),
      comentario: String(comentario || "").trim(),
      fotoUrl: fotoUrl || null,
      nomeCliente: String(nomeCliente || "").trim() || null,
      usuarioId,
      agendamentoId: agendamentoFinalizado.id,
    });
  }
}

module.exports = AvaliacaoService;
