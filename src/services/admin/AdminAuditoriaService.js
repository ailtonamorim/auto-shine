const HttpError = require("../../core/HttpError");

const PERFIS = new Set(["cliente", "parceiro", "admin", "anonimo"]);
const POR_PAGINA = 50;

function data(valor, fimDoDia) {
  if (!valor) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) throw new HttpError(400, "Data inválida. Use AAAA-MM-DD.");
  // Datas do filtro são dias no horário de Brasília (UTC-3).
  const d = new Date(`${valor}T${fimDoDia ? "23:59:59.999" : "00:00:00.000"}-03:00`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, "Data inválida.");
  return d;
}

/** Consulta da trilha de auditoria pelo painel admin (somente leitura). */
class AdminAuditoriaService {
  constructor({ auditoria }) {
    this.auditoria = auditoria;
  }

  /** Filtros: perfil, atorId, acao, sucesso (true|false), de/ate (AAAA-MM-DD), q (nome ou rota), pagina. */
  async listar(filtros = {}) {
    const where = {};
    if (filtros.perfil) {
      if (!PERFIS.has(filtros.perfil)) throw new HttpError(400, "Perfil inválido.");
      where.perfil = filtros.perfil;
    }
    if (filtros.atorId) {
      const atorId = Number(filtros.atorId);
      if (!Number.isInteger(atorId) || atorId < 1) throw new HttpError(400, "ID inválido.");
      where.atorId = atorId;
    }
    if (filtros.acao) where.acao = String(filtros.acao).slice(0, 120);
    if (filtros.sucesso === "true" || filtros.sucesso === "false") where.sucesso = filtros.sucesso === "true";
    const de = data(filtros.de, false);
    const ate = data(filtros.ate, true);
    if (de || ate) where.createdAt = { ...(de && { gte: de }), ...(ate && { lte: ate }) };
    const q = String(filtros.q || "").trim().slice(0, 100);
    if (q) {
      where.OR = [
        { atorNome: { contains: q, mode: "insensitive" } },
        { acao: { contains: q, mode: "insensitive" } },
        { rota: { contains: q, mode: "insensitive" } },
        { ip: { contains: q } },
      ];
    }
    const pagina = Math.max(1, Math.min(10000, Number.parseInt(filtros.pagina, 10) || 1));
    const { registros, total } = await this.auditoria.listar({ where, pular: (pagina - 1) * POR_PAGINA, limite: POR_PAGINA });
    return { registros, total, pagina, porPagina: POR_PAGINA, paginas: Math.max(1, Math.ceil(total / POR_PAGINA)) };
  }

  acoes() {
    return this.auditoria.acoesDistintas();
  }
}

module.exports = AdminAuditoriaService;
