const HttpError = require("../core/HttpError");

const TIPOS = ["loja", "avaliacao", "agendamento"];
const MOTIVOS_LOJA = new Set([
  "Informações divergentes",
  "Preço diferente do anunciado",
  "Atendimento inadequado",
  "Conteúdo incorreto",
  "Outro motivo",
]);

/** Denúncias abertas pelos clientes contra lojas, avaliações ou agendamentos. */
class DenunciaService {
  constructor({ denuncias, lojas, avaliacoes, agendamentos, notificacoes, usuarios }) {
    this.denuncias = denuncias;
    this.usuarios = usuarios;
    this.lojas = lojas;
    this.avaliacoes = avaliacoes;
    this.agendamentos = agendamentos;
    this.notificacoes = notificacoes;
  }

  async criar(usuarioId, corpo = {}) {
    const tipo = String(corpo?.tipo || "").trim().toLowerCase();
    const motivo = String(corpo?.motivo || "").trim();
    const detalhes = String(corpo?.detalhes || "").trim();
    const lojaId = corpo?.lojaId ? Number(corpo.lojaId) : null;
    const avaliacaoId = corpo?.avaliacaoId ? Number(corpo.avaliacaoId) : null;
    const agendamentoId = corpo?.agendamentoId ? Number(corpo.agendamentoId) : null;

    if (!TIPOS.includes(tipo)) throw new HttpError(400, "Tipo de denúncia inválido.");
    if (motivo.length < 4) throw new HttpError(400, "Informe um motivo para a denúncia.");
    if (tipo === "loja" && !MOTIVOS_LOJA.has(motivo)) throw new HttpError(400, "Selecione um motivo válido para denunciar a loja.");

    const data = {
      tipo,
      motivo: motivo.slice(0, 120),
      detalhes: detalhes ? detalhes.slice(0, 600) : null,
      status: tipo === "loja" ? "pendente" : "aberta",
      usuarioId,
    };
    Object.assign(data, await this.alvo(tipo, { lojaId, avaliacaoId, agendamentoId, usuarioId }));
    // Cópia dos nomes: a denúncia continua legível se a conta ou a loja mudar de nome ou for excluída.
    const [usuario, loja] = await Promise.all([
      this.usuarios?.buscarPorId?.(usuarioId, { select: { nome: true } }),
      data.lojaId ? this.lojas.buscarPorId(data.lojaId, { select: { nome: true } }) : null,
    ]);
    data.nomeCliente = usuario?.nome || null;
    data.lojaNome = loja?.nome || null;

    return this.denuncias.transacao(async (tx) => {
      const criada = await this.denuncias.criar(data, {}, tx);
      if (data.lojaId) {
        await this.notificacoes.notificarLoja({
          lojaId: data.lojaId,
          titulo: "Nova denúncia recebida",
          mensagem: `Sua loja recebeu uma denúncia pelo motivo: ${data.motivo}. A equipe fará a análise.`,
          tipo: "DENUNCIA_RECEBIDA",
          referenciaId: criada.id,
        }, tx);
      }
      return criada;
    });
  }

  /** Confere se o item denunciado existe e devolve os vínculos da denúncia. */
  async alvo(tipo, { lojaId, avaliacaoId, agendamentoId, usuarioId }) {
    if (tipo === "loja") {
      if (!lojaId) throw new HttpError(400, "Informe a loja denunciada.");
      const loja = await this.lojas.buscarPorId(lojaId, { select: { id: true } });
      if (!loja) throw new HttpError(404, "Loja não encontrada.");
      // A denúncia é uma tratativa interna entre cliente e loja: precisa de um agendamento do cliente nela.
      if (!agendamentoId) throw new HttpError(400, "Para denunciar a loja, selecione um agendamento seu nela.");
      const agendamento = await this.agendamentos.buscarPrimeiro({ id: agendamentoId, usuarioId, lojaId: loja.id }, { select: { id: true } });
      if (!agendamento) throw new HttpError(403, "Só é possível denunciar uma loja em que você tem um agendamento.");
      return { lojaId: loja.id, agendamentoId: agendamento.id };
    }
    if (tipo === "avaliacao") {
      if (!avaliacaoId) throw new HttpError(400, "Informe a avaliação denunciada.");
      const avaliacao = await this.avaliacoes.buscarPorId(avaliacaoId, { select: { id: true, lojaId: true } });
      if (!avaliacao) throw new HttpError(404, "Avaliação não encontrada.");
      // Mesma regra da denúncia de loja: só quem tem um agendamento na loja da avaliação.
      if (!agendamentoId) throw new HttpError(400, "Para denunciar a avaliação, selecione um agendamento seu nesta loja.");
      const agendamento = await this.agendamentos.buscarPrimeiro({ id: agendamentoId, usuarioId, lojaId: avaliacao.lojaId }, { select: { id: true } });
      if (!agendamento) throw new HttpError(403, "Só é possível denunciar uma avaliação de uma loja em que você tem um agendamento.");
      return { avaliacaoId: avaliacao.id, lojaId: avaliacao.lojaId, agendamentoId: agendamento.id };
    }
    if (!agendamentoId) throw new HttpError(400, "Informe o agendamento denunciado.");
    const agendamento = await this.agendamentos.buscarPrimeiro({ id: agendamentoId, usuarioId }, { select: { id: true, lojaId: true } });
    if (!agendamento) throw new HttpError(404, "Agendamento não encontrado.");
    return { agendamentoId: agendamento.id, lojaId: agendamento.lojaId };
  }
}

module.exports = DenunciaService;
