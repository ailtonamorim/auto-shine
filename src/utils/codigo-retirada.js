const crypto = require("crypto");

/** Código de 6 caracteres (0-9 e A-F) que o cliente mostra ao buscar o veículo. */
const FORMATO = /^[0-9A-F]{6}$/;

function gerarCodigoRetirada() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

/** Aceita minúsculas, espaços e hífens digitados pelo parceiro ("ab 12-cd" → "AB12CD"). */
function normalizarCodigoRetirada(valor) {
  return String(valor ?? "").replace(/[\s-]/g, "").toUpperCase();
}

function codigoRetiradaValido(codigo) {
  return FORMATO.test(codigo);
}

/** Conflito do índice único de codigoRetirada (dois códigos iguais sorteados). */
function conflitoDeCodigo(err) {
  const alvo = err?.meta?.target;
  return err?.code === "P2002" && (Array.isArray(alvo) ? alvo.includes("codigoRetirada") : String(alvo || "").includes("codigoRetirada"));
}

/** Gera código para os agendamentos que ainda não têm (dados antigos e seed). */
async function preencherCodigosAusentes(prisma) {
  const semCodigo = await prisma.agendamento.findMany({ where: { codigoRetirada: null }, select: { id: true } });
  for (const { id } of semCodigo) {
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      try {
        await prisma.agendamento.update({ where: { id }, data: { codigoRetirada: gerarCodigoRetirada() } });
        break;
      } catch (err) {
        if (!conflitoDeCodigo(err) || tentativa === 4) throw err;
      }
    }
  }
  return semCodigo.length;
}

module.exports = { gerarCodigoRetirada, normalizarCodigoRetirada, codigoRetiradaValido, conflitoDeCodigo, preencherCodigosAusentes };
