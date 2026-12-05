/** Variáveis obrigatórias para o servidor subir (o .env local ou o painel do Render). */
const OBRIGATORIAS = [
  "JWT_SECRET",
  "SESSION_SECRET",
  "ADMIN_LOGIN",
  "ADMIN_SENHA",
  "DATA_ENCRYPTION_KEY",
  "DATA_INDEX_KEY",
];

/** Encerra o processo com uma mensagem clara se faltar configuração ou se as chaves forem inválidas. */
function validarAmbiente() {
  const ausentes = OBRIGATORIAS.filter((chave) => !process.env[chave]);
  if (ausentes.length) {
    console.error(`Configuracao obrigatoria ausente: ${ausentes.join(", ")}. Confira o arquivo .env.`);
    process.exit(1);
  }
  const { validarChavesCriptograficas } = require("../utils/crypto");
  try {
    validarChavesCriptograficas();
  } catch (err) {
    console.error(`Configuracao criptografica invalida: ${err.message}`);
    process.exit(1);
  }
}

/** Duração máxima da sessão em milissegundos (SESSION_MAX_MINUTES, padrão 15). */
function duracaoSessaoMs() {
  const minutos = Number(process.env.SESSION_MAX_MINUTES ?? 15);
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > 1440) {
    throw new Error("SESSION_MAX_MINUTES deve ser um numero inteiro entre 1 e 1440.");
  }
  return minutos * 60 * 1000;
}

module.exports = { validarAmbiente, duracaoSessaoMs, OBRIGATORIAS };
