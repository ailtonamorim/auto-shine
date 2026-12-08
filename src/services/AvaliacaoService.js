const HttpError = require("../core/HttpError");
const { fotoAvaliacaoValida } = require("../utils/validators");
const { imagemModerada: imagemModeradaPadrao } = require("../utils/imagem");

// Denúncia concluída (inclusive com os nomes antigos dos status).
const STATUS_DENUNCIA_CONCLUIDA = ["procedente", "rejeitada", "resolvida", "arquivada"];

/** Regras das avaliações feitas pelos clientes. */
class AvaliacaoService {
  constructor({ avaliacoes, lojas, agendamentos, notificacoes, denuncias = null, imagemModerada = imagemModeradaPadrao }) {
    this.imagemModerada = imagemModerada;
    this.denuncias = denuncias;
    this.avaliacoes = avaliacoes;
    this.notificacoes = notificacoes;
    this.lojas = lojas;
    this.agendamentos = agendamentos;
  }

  async listarDaLoja(lojaId) {
    const loja = await this.lojas.buscarDisponivel(lojaId, { select: { id: true } });
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    return this.avaliacoes.listarVisiveisDaLoja(lojaId);
  }

  /**
   * Uma avaliação por atendimento finalizado: o cliente que voltou à loja pode avaliar
   * cada novo atendimento. Sem agendamentoId, usa o atendimento finalizado mais recente ainda sem avaliação.
   */
  async criar(usuarioId, { lojaId, agendamentoId, nota, comentario, fotoUrl, nomeCliente }) {
    if (!lojaId || !nota) throw new HttpError(400, "Loja e nota são obrigatórios.");
    if (Number(nota) < 1 || Number(nota) > 5) throw new HttpError(400, "Nota deve ser entre 1 e 5.");
    if (String(comentario || "").trim().length < 8) throw new HttpError(400, "Comentário deve ter pelo menos 8 caracteres.");
    if (!fotoAvaliacaoValida(fotoUrl)) throw new HttpError(400, "Foto deve ser uma URL http/https ou imagem PNG, JPG ou WEBP de ate 2 MB.");
    const loja = await this.lojas.buscarDisponivel(Number(lojaId), { select: { id: true } });
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    // Quem denunciou a loja não a avalia enquanto a denúncia estiver em andamento:
    // a mesma reclamação não vira também uma nota ruim. Concluída a denúncia, a avaliação volta a valer.
    if (this.denuncias) {
      const denunciaAberta = await this.denuncias.buscarPrimeiro(
        { tipo: "loja", lojaId: Number(lojaId), usuarioId, status: { notIn: STATUS_DENUNCIA_CONCLUIDA } },
        { select: { id: true } },
      );
      if (denunciaAberta) throw new HttpError(409, "Você denunciou esta loja e a denúncia ainda está em análise. A avaliação fica liberada quando a denúncia for concluída.");
    }
    const agendamentoFinalizado = await this.agendamentos.buscarPrimeiro(
      { lojaId: Number(lojaId), usuarioId, status: "finalizado", avaliacao: null, ...(Number(agendamentoId) > 0 ? { id: Number(agendamentoId) } : {}) },
      { orderBy: { createdAt: "desc" }, select: { id: true } },
    );
    if (!agendamentoFinalizado) {
      // Diferencia "já avaliou todos" de "nunca teve atendimento finalizado".
      const finalizado = await this.agendamentos.buscarPrimeiro({ lojaId: Number(lojaId), usuarioId, status: "finalizado" }, { select: { id: true } });
      if (finalizado) throw new HttpError(409, "Você já avaliou este atendimento. Cada atendimento finalizado pode ser avaliado uma vez.");
      throw new HttpError(403, "Voce so pode avaliar depois de ter um agendamento finalizado nesta loja.");
    }
    // A foto passa pela moderação de conteúdo e é gravada como arquivo (não fica em base64 no banco).
    const fotoModerada = fotoUrl ? await this.imagemModerada(fotoUrl, { escopo: "avaliacao", nomeArquivo: "avaliacao" }) : null;
    const avaliacao = await this.avaliacoes.criar({
      lojaId: Number(lojaId),
      nota: Number(nota),
      comentario: String(comentario || "").trim(),
      fotoUrl: fotoModerada || null,
      nomeCliente: String(nomeCliente || "").trim() || null,
      usuarioId,
      agendamentoId: agendamentoFinalizado.id,
    });
    await this.avisarParceiro(avaliacao);
    return avaliacao;
  }

  /** Sininho do parceiro: nova avaliação. Falha no aviso não desfaz a avaliação. */
  async avisarParceiro(avaliacao) {
    if (!this.notificacoes?.notificarLoja) return;
    try {
      const nome = avaliacao.nomeCliente || "Um cliente";
      await this.notificacoes.notificarLoja({
        lojaId: avaliacao.lojaId,
        titulo: "Nova avaliação",
        mensagem: `${nome} avaliou sua loja com nota ${avaliacao.nota}.`,
        tipo: "NOVA_AVALIACAO",
        referenciaId: avaliacao.id,
      });
    } catch (err) {
      console.error("Não foi possível avisar o parceiro da avaliação:", err.message);
    }
  }
}

module.exports = AvaliacaoService;
