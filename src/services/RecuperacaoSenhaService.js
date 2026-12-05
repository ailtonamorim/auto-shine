const crypto = require("crypto");
const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const { normalizarEmail, emailValido } = require("../utils/validators");
const { erroSenha, hashTokenRecuperacao, dadosTrocaSenha } = require("../utils/senha");

const TIPOS_CONTA = ["usuario", "dono"];
const VALIDADE_LINK_MS = 60 * 60 * 1000;
const LINK_INVALIDO = { error: "Link de recuperação inválido ou expirado.", code: "RESET_TOKEN_INVALIDO" };

/** Recuperação de senha por link enviado ao e-mail confirmado da conta. */
class RecuperacaoSenhaService {
  /**
   * @param {object} deps
   * @param {object} deps.contas repositórios por tipo de conta: { usuario, dono }
   * @param {object} deps.email módulo config/email (transporte e envio)
   * @param {Function} deps.solicitarVerificacao reenvia a confirmação de e-mail
   */
  constructor({ contas, email, solicitarVerificacao }) {
    this.contas = contas;
    this.email = email;
    this.solicitarVerificacao = solicitarVerificacao;
  }

  /** Valida o pedido antes de qualquer consulta (erros de entrada e serviço indisponível). */
  validarSolicitacao({ email, tipo } = {}) {
    if (typeof email !== "string" || !TIPOS_CONTA.includes(tipo)) throw new HttpError(400, "Informe email e tipo de conta.");
    const emailNorm = normalizarEmail(email);
    if (!emailValido(emailNorm)) throw new HttpError(400, "Email inválido.");
    if (!this.email.emailTransporter) {
      throw new HttpError(503, "A recuperação de senha está temporariamente indisponível. Tente novamente mais tarde.");
    }
    return emailNorm;
  }

  /** Resposta sempre igual, exista a conta ou não, para não revelar quais e-mails estão cadastrados. */
  async solicitar(emailNorm, tipo) {
    const repo = this.contas[tipo];
    const conta = await repo.buscarPorEmail(emailNorm);
    if (conta && !conta.emailVerificadoEm) {
      await this.solicitarVerificacao(conta, tipo);
      return;
    }
    if (!conta) return;
    const token = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashTokenRecuperacao(token);
    const reservado = await repo.atualizarVarios(
      { id: conta.id, email: emailNorm, emailVerificadoEm: conta.emailVerificadoEm, authVersion: conta.authVersion },
      { resetToken: tokenHash, resetTokenExpiry: new Date(Date.now() + VALIDADE_LINK_MS) },
    );
    if (reservado.count !== 1) return;
    try {
      await this.email.enviarEmailReset({ para: emailNorm, nome: conta.nome, token, tipo });
    } catch {
      // Não remova um link mais recente se duas solicitações concorrerem.
      await repo.atualizarVarios({ id: conta.id, resetToken: tokenHash }, { resetToken: null, resetTokenExpiry: null });
      throw new Error("RESET_EMAIL_FAILURE");
    }
  }

  validarConfirmacao({ token, novaSenha, tipo } = {}) {
    if (!TIPOS_CONTA.includes(tipo)) throw new HttpError(400, "Tipo de conta inválido.");
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, LINK_INVALIDO);
    const erro = erroSenha(novaSenha);
    if (erro) throw new HttpError(400, erro);
  }

  async confirmar({ token, novaSenha, tipo }) {
    const repo = this.contas[tipo];
    const tokenHash = hashTokenRecuperacao(token);
    const conta = await repo.buscarUnico({ resetToken: tokenHash });
    if (!conta || !conta.emailVerificadoEm || !conta.resetTokenExpiry || conta.resetTokenExpiry <= new Date()) {
      throw new HttpError(400, LINK_INVALIDO);
    }
    const senhaHash = await bcrypt.hash(novaSenha, 10);
    // Escrita atômica: apenas uma confirmação pode consumir o link.
    // A expiração é conferida de novo depois do cálculo do hash.
    const result = await repo.atualizarVarios({
      id: conta.id, resetToken: tokenHash, resetTokenExpiry: { gt: new Date() },
      authVersion: conta.authVersion, email: conta.email, emailVerificadoEm: conta.emailVerificadoEm,
    }, dadosTrocaSenha(senhaHash));
    if (result.count !== 1) throw new HttpError(400, LINK_INVALIDO);
  }
}

module.exports = RecuperacaoSenhaService;
