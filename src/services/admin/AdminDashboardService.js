const HttpError = require("../../core/HttpError");

const PERIODOS = [1, 7, 30];
const DIA_MS = 24 * 60 * 60 * 1000;
// Reservas canceladas ou expiradas (sem confirmação) não geram receita.
const SEM_RECEITA = new Set(["cancelado", "expirado"]);

const chaveDia = (data) => `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
const rotuloDia = (data) => `${String(data.getDate()).padStart(2, "0")}/${String(data.getMonth() + 1).padStart(2, "0")}`;
const porNome = (a, b) => a.nome.localeCompare(b.nome, "pt-BR");

/** Valor histórico: valorServico; reservas antigas usam o snapshot em centavos; por último, o preço atual. */
const valorAgendamento = (a) => a.valorServico ?? (a.precoCentavos != null ? a.precoCentavos / 100 : a.servico.preco);

function dataValida(valor) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [ano, mes, dia] = valor.split("-").map(Number);
  const data = new Date(ano, mes - 1, dia);
  return data.getFullYear() === ano && data.getMonth() === mes - 1 && data.getDate() === dia;
}

/** Indicadores, gráfico diário e rankings do painel admin. */
class AdminDashboardService {
  constructor({ relatorios, comissaoPercent }) {
    this.relatorios = relatorios;
    this.comissaoPercent = comissaoPercent;
  }

  /** Converte a consulta (período fixo ou intervalo personalizado) em datas locais. */
  intervalo({ periodo, inicio: inicioParam, fim: fimParam }) {
    const periodoDias = Number(periodo);
    const inicioTexto = typeof inicioParam === "string" ? inicioParam : "";
    const fimTexto = typeof fimParam === "string" ? fimParam : "";
    const personalizado = Boolean(inicioTexto || fimTexto);
    if (!personalizado && !PERIODOS.includes(periodoDias)) {
      throw new HttpError(400, "Período inválido. Use 1, 7, 30 dias ou informe um intervalo personalizado.");
    }
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    if (!personalizado) {
      const inicio = new Date(hoje);
      inicio.setDate(inicio.getDate() - periodoDias + 1);
      const fimExclusivo = new Date(hoje);
      fimExclusivo.setDate(fimExclusivo.getDate() + 1);
      return { inicio, fimExclusivo, dias: periodoDias, personalizado, hoje };
    }
    if (!dataValida(inicioTexto) || !dataValida(fimTexto)) throw new HttpError(400, "Informe as datas inicial e final em um formato válido.");
    const [ia, im, id] = inicioTexto.split("-").map(Number);
    const [fa, fm, fd] = fimTexto.split("-").map(Number);
    const inicio = new Date(ia, im - 1, id);
    const fim = new Date(fa, fm - 1, fd);
    const dias = Math.round((Date.UTC(fa, fm - 1, fd) - Date.UTC(ia, im - 1, id)) / 86400000) + 1;
    if (inicio > fim) throw new HttpError(400, "A data inicial deve ser anterior ou igual à data final.");
    if (fim > hoje) throw new HttpError(400, "A data final não pode estar no futuro.");
    if (dias > 366) throw new HttpError(400, "O intervalo personalizado deve ter no máximo 366 dias.");
    const fimExclusivo = new Date(fim);
    fimExclusivo.setDate(fimExclusivo.getDate() + 1);
    return { inicio, fimExclusivo, dias, personalizado, hoje };
  }

  async gerar(query) {
    const intervalo = this.intervalo(query);
    const dados = await this.relatorios.dadosDashboard({ ...intervalo, inicioPendencia: new Date(intervalo.hoje.getTime() - DIA_MS) });
    const { inicio, fimExclusivo, dias: diasNoPeriodo, personalizado } = intervalo;

    const dias = Array.from({ length: diasNoPeriodo }, (_, index) => {
      const data = new Date(inicio);
      data.setDate(inicio.getDate() + index);
      return { data: chaveDia(data), label: rotuloDia(data), total: 0, receita: 0 };
    });
    const diasPorChave = new Map(dias.map((dia) => [dia.data, dia]));
    const totaisPorLoja = new Map();
    const comReceita = dados.agendamentos.filter((a) => !SEM_RECEITA.has(a.status));
    const gmvEstimado = comReceita.reduce((total, a) => total + valorAgendamento(a), 0);
    dados.agendamentos.forEach((a) => {
      const dia = diasPorChave.get(chaveDia(a.createdAt));
      if (dia) {
        dia.total += 1;
        if (!SEM_RECEITA.has(a.status)) dia.receita += valorAgendamento(a);
      }
      totaisPorLoja.set(a.lojaId, (totaisPorLoja.get(a.lojaId) || 0) + 1);
    });

    const fimInclusivo = new Date(fimExclusivo);
    fimInclusivo.setDate(fimInclusivo.getDate() - 1);
    const total = dados.agendamentos.length;

    return {
      periodoDias: diasNoPeriodo,
      intervalo: { inicio: chaveDia(inicio), fim: chaveDia(fimInclusivo), personalizado },
      indicadores: {
        novosCadastros: dados.clientesNovos + dados.parceirosNovos,
        agendamentos: total,
        taxaCancelamento: total ? (dados.cancelados / total) * 100 : 0,
        notaMedia: dados.avaliacoes._avg.nota,
        totalAvaliacoes: dados.avaliacoes._count._all,
        gmvEstimado,
        receitaPlataformaEstimada: gmvEstimado * (this.comissaoPercent / 100),
        ticketMedioEstimado: comReceita.length ? gmvEstimado / comReceita.length : 0,
        agendamentosNaoCancelados: comReceita.length,
        agendamentosSemValorHistorico: comReceita.filter((item) => item.valorServico === null).length,
        taxaComissaoSimuladaPercent: this.comissaoPercent,
      },
      pendencias: { denunciasAbertas: dados.denunciasAbertas, lojasPendentes: dados.lojasPendentes, agendamentosAntigos: dados.agendamentosAntigos },
      agendamentosPorDia: dias,
      rankings: this.rankings(dados, totaisPorLoja),
    };
  }

  rankings({ lojas, avaliacoesPorLoja }, totaisPorLoja) {
    const nomePorLoja = new Map(lojas.map((loja) => [loja.id, loja.nome]));
    return {
      agendamentos: [...totaisPorLoja.entries()]
        .map(([lojaId, total]) => ({ lojaId, nome: nomePorLoja.get(lojaId), total }))
        .sort((a, b) => b.total - a.total || porNome(a, b))
        .slice(0, 5),
      avaliacoes: avaliacoesPorLoja
        .map((item) => ({ lojaId: item.lojaId, nome: nomePorLoja.get(item.lojaId), nota: item._avg.nota, total: item._count._all }))
        .sort((a, b) => b.nota - a.nota || b.total - a.total || porNome(a, b))
        .slice(0, 5),
      favoritos: lojas
        .filter((loja) => loja._count.favoritos > 0)
        .map((loja) => ({ lojaId: loja.id, nome: loja.nome, total: loja._count.favoritos }))
        .sort((a, b) => b.total - a.total || porNome(a, b))
        .slice(0, 5),
    };
  }
}

module.exports = AdminDashboardService;
