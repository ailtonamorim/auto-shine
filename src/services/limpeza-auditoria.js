// Retenção da trilha de auditoria (LGPD: guardar só pelo tempo necessário).
// Ao iniciar e a cada 24 h, remove registros mais antigos que AUDITORIA_DIAS (padrão 180).
const prisma = require("../config/database");
const AuditoriaRepository = require("../repositories/AuditoriaRepository");

const DIA_MS = 24 * 60 * 60 * 1000;

function diasDeRetencao() {
  const dias = Number(process.env.AUDITORIA_DIAS);
  return Number.isInteger(dias) && dias >= 1 ? dias : 180;
}

async function limparAuditoria(repo = new AuditoriaRepository(prisma), agora = Date.now()) {
  const limite = new Date(agora - diasDeRetencao() * DIA_MS);
  const { count } = await repo.removerAnterioresA(limite);
  if (count) console.log(`Auditoria: ${count} registro(s) com mais de ${diasDeRetencao()} dias removido(s).`);
  return count;
}

function iniciarLimpezaAuditoria() {
  const rodar = () => limparAuditoria().catch((err) => console.warn("Auditoria: limpeza falhou:", err?.message || err));
  rodar();
  const timer = setInterval(rodar, DIA_MS);
  timer.unref?.();
  return { parar: () => clearInterval(timer) };
}

module.exports = { iniciarLimpezaAuditoria, limparAuditoria, diasDeRetencao };
