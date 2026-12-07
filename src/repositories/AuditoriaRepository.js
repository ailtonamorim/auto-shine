/** Trilha de auditoria: só insere, consulta e remove registros antigos (nunca altera). */
class AuditoriaRepository {
  constructor(prisma) {
    this.prisma = prisma;
  }

  registrar(dados) {
    return this.prisma.registroAuditoria.create({ data: dados });
  }

  async listar({ where = {}, pular = 0, limite = 50 } = {}) {
    const [registros, total] = await Promise.all([
      this.prisma.registroAuditoria.findMany({ where, orderBy: { id: "desc" }, skip: pular, take: limite }),
      this.prisma.registroAuditoria.count({ where }),
    ]);
    return { registros, total };
  }

  async acoesDistintas() {
    const linhas = await this.prisma.registroAuditoria.findMany({ distinct: ["acao"], select: { acao: true }, orderBy: { acao: "asc" } });
    return linhas.map((l) => l.acao);
  }

  removerAnterioresA(data) {
    return this.prisma.registroAuditoria.deleteMany({ where: { createdAt: { lt: data } } });
  }
}

module.exports = AuditoriaRepository;
