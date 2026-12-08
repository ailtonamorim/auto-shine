const crypto = require("crypto");
const prisma = require("../config/database");
const { emailTransporter, enviarEmailVerificacao } = require("../config/email");
const { hashTokenRecuperacao } = require("./senha");

const mensagemVerificacao = "Se houver uma conta pendente com este e-mail, enviaremos um código de confirmação. Confira também o spam. Aguarde um minuto antes de solicitar novamente.";
const camposLimparVerificacao = { emailVerificacaoToken: null, emailVerificacaoExpiraEm: null, emailVerificacaoEnviadaEm: null, emailVerificacaoTentativas: 0 };
// Código de 6 dígitos, válido por 30 minutos e com até 5 tentativas.
const VALIDADE_CODIGO_MS = 30 * 60 * 1000;
const LIMITE_TENTATIVAS = 5;

/**
 * O código é guardado só como hash, ligado ao tipo de conta e ao e-mail: o mesmo número
 * em duas contas gera hashes diferentes (a coluna é única).
 */
function hashCodigoVerificacao(tipo, email, codigo) {
  return hashTokenRecuperacao(`verificacao:${tipo}:${String(email || "").toLowerCase()}:${codigo}`);
}

function gerarCodigo() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

function exigirEnvioEmail() {
  if (!emailTransporter) {
    const erro = new Error("O envio de e-mail está indisponível. Tente novamente mais tarde.");
    erro.status = 503;
    throw erro;
  }
}

function pendenciaEmail(conta) {
  if (conta.emailVerificadoEm && conta.email) return null;
  return {
    code: conta.email ? "EMAIL_NAO_VERIFICADO" : "EMAIL_NECESSARIO",
    error: conta.email ? "Confirme seu e-mail para acessar a conta. Digite o código enviado ou solicite um novo." : "Vincule e confirme um e-mail usando seu login e senha atuais.",
  };
}

async function solicitarVerificacao(conta, tipo) {
  exigirEnvioEmail();
  if (!conta.email || conta.emailVerificadoEm) return false;
  const model = prisma[tipo];
  const codigo = gerarCodigo();
  const tokenHash = hashCodigoVerificacao(tipo, conta.email, codigo);
  const agora = new Date();
  // Reserva atômica do envio: cooldown por conta também entre processos.
  const result = await model.updateMany({ where: {
    id: conta.id, email: conta.email, authVersion: conta.authVersion,
    emailVerificadoEm: null,
    OR: [{ emailVerificacaoEnviadaEm: null }, { emailVerificacaoEnviadaEm: { lte: new Date(agora.getTime() - 60000) } }],
  }, data: {
    emailVerificacaoToken: tokenHash,
    emailVerificacaoExpiraEm: new Date(agora.getTime() + VALIDADE_CODIGO_MS),
    emailVerificacaoEnviadaEm: agora,
    emailVerificacaoTentativas: 0,
  } });
  if (result.count !== 1) return false;
  try {
    await enviarEmailVerificacao({ para: conta.email, nome: conta.nome, codigo, tipo });
  } catch {
    await model.updateMany({ where: { id: conta.id, emailVerificacaoToken: tokenHash }, data: camposLimparVerificacao });
    throw new Error("EMAIL_VERIFICACAO_FALHOU");
  }
  return true;
}

async function responderCadastroPendente(res, conta, tipo) {
  try {
    await solicitarVerificacao(conta, tipo);
    return res.status(201).json({ verificacaoPendente: true, mensagem: "Cadastro recebido. Enviamos um código de 6 dígitos para o seu e-mail. Digite o código para confirmar antes de entrar." });
  } catch {
    return res.status(503).json({ verificacaoPendente: true, code: "EMAIL_ENVIO_FALHOU", error: "Seu cadastro ficou pendente, mas não foi possível enviar o e-mail. Solicite um novo código de confirmação." });
  }
}

module.exports = { hashCodigoVerificacao, LIMITE_TENTATIVAS, exigirEnvioEmail, pendenciaEmail, solicitarVerificacao, responderCadastroPendente, mensagemVerificacao, camposLimparVerificacao };
