const HttpError = require("../../core/HttpError");
const { fotoAvaliacaoValida } = require("../../utils/validators");

const avaliacaoInclude = {
  usuario: { select: { id: true, nome: true, email: true } },
  loja: { select: { id: true, nome: true } },
  _count: { select: { denuncias: true } },
};
const denunciaInclude = {
  usuario: { select: { id: true, nome: true, email: true } },
  loja: { select: { id: true, nome: true, bloqueado: true } },
  avaliacao: { select: { id: true, comentario: true, nota: true } },
  agendamento: { select: { id: true, data: true, hora: true, status: true } },
};
const STATUS_DENUNCIA = ["pendente", "em_analise", "aguardando_defesa", "contestada", "rejeitada", "procedente"];
const CONCLUSIVOS = ["procedente", "rejeitada"];
/** Nomes antigos de status ainda enviados por telas anteriores. */
const STATUS_LEGADO = { resolvida: "procedente", arquivada: "rejeitada", aberta: "pendente" };

/** Moderação de avaliações e análise de denúncias. */
class AdminModeracaoService {
  constructor({ avaliacoes, denuncias, lojas, notificacoes }) {
    this.avaliacoes = avaliacoes;
    this.denuncias = denuncias;
    this.lojas = lojas;
    this.notificacoes = notificacoes;
  }

  // --- Avaliações ---

  listarAvaliacoes() {
    return this.avaliacoes.listar({ include: avaliacaoInclude, orderBy: { createdAt: "desc" }, take: 300 });
  }

  async detalharAvaliacao(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const avaliacao = await this.avaliacoes.buscarPorId(id, { include: avaliacaoInclude });
    if (!avaliacao) throw new HttpError(404, "Avaliacao nao encontrada.");
    return avaliacao;
  }

  async atualizarAvaliacao(id, corpo = {}) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const atual = await this.avaliacoes.buscarPorId(id);
    if (!atual) throw new HttpError(404, "Avaliacao nao encontrada.");
    const nota = corpo?.nota === undefined ? atual.nota : Number(corpo.nota);
    const comentario = corpo?.comentario === undefined ? atual.comentario : String(corpo.comentario || "").trim();
    const fotoUrl = corpo?.fotoUrl === undefined ? atual.fotoUrl : String(corpo.fotoUrl || "").trim();
    const nomeCliente = corpo?.nomeCliente === undefined ? atual.nomeCliente : String(corpo.nomeCliente || "").trim();
    if (!Number.isInteger(nota) || nota < 1 || nota > 5) throw new HttpError(400, "Nota deve ser um inteiro entre 1 e 5.");
    if (!fotoAvaliacaoValida(fotoUrl)) throw new HttpError(400, "Foto deve ser uma URL http/https ou imagem PNG, JPG ou WEBP de ate 2 MB.");
    return this.avaliacoes.atualizar(id, { nota, comentario: comentario || null, fotoUrl: fotoUrl || null, nomeCliente: nomeCliente || null }, { include: avaliacaoInclude });
  }

  /** Bloqueada, a avaliação some da loja mas continua registrada. */
  async definirBloqueioAvaliacao(id, bloqueado) {
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "ID invalido.");
    return this.avaliacoes.atualizar(id, { bloqueado });
  }

  async excluirAvaliacao(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    await this.denuncias.removerVarios({ avaliacaoId: id });
    await this.avaliacoes.remover(id);
  }

  // --- Denúncias ---

  listarDenuncias() {
    return this.denuncias.listar({ include: denunciaInclude, orderBy: { createdAt: "desc" }, take: 300 });
  }

  async excluirDenuncia(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    await this.denuncias.remover(id);
  }

  /** Converte nomes antigos de status (PUT /denuncias/:id/status) e valida. */
  static statusLegado(id, valor) {
    const recebido = String(valor || "").trim().toLowerCase();
    const status = STATUS_LEGADO[recebido] || recebido;
    if (!Number.isInteger(id) || id < 1 || !STATUS_DENUNCIA.includes(status)) throw new HttpError(400, "Status inválido.");
    return status;
  }

  /**
   * Muda o status e/ou o parecer. "procedente" bloqueia a loja; concluir exige parecer.
   * O parceiro é notificado conforme a etapa (defesa solicitada, em análise, concluída).
   */
  async atualizarDenuncia(id, corpo = {}) {
    const statusInformado = corpo?.status !== undefined;
    const status = String(corpo?.status || "").trim().toLowerCase().replaceAll("-", "_");
    const parecerAdmin = corpo?.parecerAdmin === undefined ? undefined : String(corpo.parecerAdmin).trim();
    const bloquearLoja = corpo?.bloquearLoja === true || status === "procedente";

    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "ID inválido.");
    if (statusInformado && !STATUS_DENUNCIA.includes(status)) throw new HttpError(400, "Status inválido.");
    if (!statusInformado && !bloquearLoja) throw new HttpError(400, "Informe um status ou solicite o bloqueio da loja.");
    if (parecerAdmin !== undefined && parecerAdmin.length > 5000) throw new HttpError(400, "O parecer deve ter no máximo 5.000 caracteres.");
    if (CONCLUSIVOS.includes(status) && (!parecerAdmin || parecerAdmin.length < 10)) {
      throw new HttpError(400, "Informe um parecer com pelo menos 10 caracteres antes de concluir a denúncia.");
    }

    const denuncia = await this.denuncias.transacao(async (tx) => {
      const atual = await this.denuncias.buscarPorId(id, { select: { id: true, lojaId: true, motivo: true } }, tx);
      if (!atual) return null;
      if (bloquearLoja && !atual.lojaId) throw new HttpError(400, "Esta denúncia não está vinculada a uma loja.");

      const data = {};
      if (statusInformado) data.status = status;
      if (parecerAdmin !== undefined) data.parecerAdmin = parecerAdmin || null;
      const atualizada = await this.denuncias.atualizar(id, data, { include: { loja: { select: { id: true, nome: true, bloqueado: true } } } }, tx);
      if (bloquearLoja) await this.lojas.atualizar(atual.lojaId, { bloqueado: true }, {}, tx);
      const aviso = atual.lojaId && AdminModeracaoService.avisoAoParceiro({ status, bloquearLoja, parecerAdmin, motivo: atual.motivo });
      if (aviso) await this.notificacoes.criar({ lojaId: atual.lojaId, referenciaId: atual.id, ...aviso }, {}, tx);
      return atualizada;
    });
    if (!denuncia) throw new HttpError(404, "Denúncia não encontrada.");
    return denuncia;
  }

  /** Notificação para o parceiro de acordo com a nova etapa da denúncia (ou null). */
  static avisoAoParceiro({ status, bloquearLoja, parecerAdmin, motivo }) {
    if (status === "aguardando_defesa") {
      return {
        tipo: "SOLICITACAO_DEFESA",
        titulo: "A equipe solicitou sua defesa",
        mensagem: `Envie sua resposta sobre a denúncia: "${motivo}". Você pode anexar comprovantes pelo painel do parceiro.`,
      };
    }
    if (status === "em_analise") {
      return {
        tipo: "DENUNCIA_EM_ANALISE",
        titulo: "Denúncia em análise",
        mensagem: `A equipe iniciou a análise da denúncia: "${motivo}". Nenhuma decisão final foi tomada ainda.`,
      };
    }
    if (CONCLUSIVOS.includes(status) || bloquearLoja) {
      const resultado = status === "procedente" || bloquearLoja
        ? { titulo: "Denúncia concluída: procedente", mensagem: "A denúncia foi considerada procedente e a loja foi bloqueada." }
        : { titulo: "Denúncia concluída: rejeitada", mensagem: "A denúncia foi rejeitada e não houve bloqueio da loja." };
      return {
        tipo: "DENUNCIA_CONCLUIDA",
        titulo: resultado.titulo,
        mensagem: `${resultado.mensagem}${parecerAdmin ? ` Parecer: ${parecerAdmin}` : ""}`,
      };
    }
    return null;
  }
}

module.exports = AdminModeracaoService;
