/** Consultas agregadas do painel admin (contagens, médias e agrupamentos de várias tabelas). */
class RelatorioAdminRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  /** Tudo o que o dashboard precisa para o intervalo [inicio, fimExclusivo). */
  async dadosDashboard({ inicio, fimExclusivo, inicioPendencia }) {
    const db = this.prisma;
    const dataFiltro = { gte: inicio, lt: fimExclusivo };
    const [clientesNovos, parceirosNovos, agendamentos, cancelados, avaliacoes, denunciasAbertas, lojasPendentes, agendamentosAntigos, lojas, avaliacoesPorLoja] = await Promise.all([
      db.usuario.count({ where: { createdAt: dataFiltro } }),
      db.dono.count({ where: { createdAt: dataFiltro } }),
      db.agendamento.findMany({
        where: { createdAt: dataFiltro },
        select: { createdAt: true, status: true, lojaId: true, valorServico: true, precoCentavos: true, servico: { select: { preco: true } } },
      }),
      db.agendamento.count({ where: { createdAt: dataFiltro, status: "cancelado" } }),
      db.avaliacao.aggregate({ where: { createdAt: dataFiltro, bloqueado: false }, _avg: { nota: true }, _count: { _all: true } }),
      // Toda denúncia ainda não concluída (denúncias de loja começam como "pendente").
      db.denuncia.count({ where: { status: { notIn: ["procedente", "rejeitada"] } } }),
      db.loja.count({ where: { statusAprovacao: "pendente" } }),
      db.agendamento.count({ where: { status: "pendente", createdAt: { lt: inicioPendencia } } }),
      db.loja.findMany({ select: { id: true, nome: true, _count: { select: { favoritos: true } } } }),
      db.avaliacao.groupBy({ by: ["lojaId"], where: { createdAt: dataFiltro, bloqueado: false }, _avg: { nota: true }, _count: { _all: true } }),
    ]);
    return { clientesNovos, parceirosNovos, agendamentos, cancelados, avaliacoes, denunciasAbertas, lojasPendentes, agendamentosAntigos, lojas, avaliacoesPorLoja };
  }

  /** Lojas com pelo menos um favorito, da mais favoritada para a menos. */
  async lojasFavoritadas() {
    const lojas = await this.prisma.loja.findMany({ select: { id: true, nome: true, endereco: true, fotoUrl: true, bloqueado: true, _count: { select: { favoritos: true } } } });
    return lojas
      .map((loja) => ({ id: loja.id, nome: loja.nome, endereco: loja.endereco, fotoUrl: loja.fotoUrl, bloqueado: loja.bloqueado, totalFavoritos: loja._count?.favoritos || 0 }))
      .filter((loja) => loja.totalFavoritos > 0)
      .sort((a, b) => b.totalFavoritos !== a.totalFavoritos ? b.totalFavoritos - a.totalFavoritos : a.nome.localeCompare(b.nome, "pt-BR"));
  }
}

module.exports = RelatorioAdminRepository;
