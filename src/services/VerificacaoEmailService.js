const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const { normalizarEmail, emailValido, normalizarLoginDono } = require("../utils/validators");
const { hashTokenRecuperacao } = require("../utils/senha");

const TIPOS_CONTA = ["usuario", "dono"];
const CODIGO_INVALIDO = { code: "EMAIL_CODIGO_INVALIDO", error: "Código inválido ou expirado. Confira os 6 dígitos ou solicite um novo código." };
const CODIGO_BLOQUEADO = { code: "EMAIL_CODIGO_BLOQUEADO", error: "Muitas tentativas erradas. Solicite um novo código de confirmação." };

/** Confirmação de e-mail de clientes e parceiros. */
class VerificacaoEmailService {
  /**
   * @param {object} deps
   * @param {object} deps.contas repositórios por tipo de conta: { usuario, dono }
   * @param {object} deps.verificacao módulo utils/verificacao-email (envio do link)
   */
  constructor({ contas, verificacao }) {
    this.contas = contas;
    this.verificacao = verificacao;
  }

  get mensagem() {
    return this.verificacao.mensagemVerificacao;
  }

  async solicitar({ email, tipo } = {}) {
    if (!TIPOS_CONTA.includes(tipo) || typeof email !== "string" || !emailValido(email)) {
      throw new HttpError(400, "Informe um e-mail válido e o tipo de conta.");
    }
    this.verificacao.exigirEnvioEmail();
    const conta = await this.contas[tipo].buscarPorEmail(normalizarEmail(email));
    if (conta) await this.verificacao.solicitarVerificacao(conta, tipo);
  }

  /**
   * Confirma o e-mail com o código de 6 dígitos enviado por e-mail (o link do e-mail só abre esta tela).
   * O código vale uma vez, por 30 minutos, e é invalidado na 5ª tentativa errada.
   * Confirmar também invalida sessões e links de senha anteriores.
   */
  async confirmar({ email, tipo, codigo } = {}) {
    const codigoLimpo = String(codigo || "").replace(/\D/g, "");
    if (!TIPOS_CONTA.includes(tipo) || typeof email !== "string" || !emailValido(email) || codigoLimpo.length !== 6) {
      throw new HttpError(400, CODIGO_INVALIDO);
    }
    const emailNorm = normalizarEmail(email);
    const limite = this.verificacao.LIMITE_TENTATIVAS || 5;
    const pendente = { email: emailNorm, emailVerificadoEm: null, emailVerificacaoExpiraEm: { gt: new Date() }, emailVerificacaoTentativas: { lte: limite - 1 } };
    const result = await this.contas[tipo].atualizarVarios({
      ...pendente, emailVerificacaoToken: this.verificacao.hashCodigoVerificacao(tipo, emailNorm, codigoLimpo),
    }, {
      emailVerificadoEm: new Date(), ...this.verificacao.camposLimparVerificacao,
      resetToken: null, resetTokenExpiry: null, authVersion: { increment: 1 },
    });
    if (result.count === 1) return;
    // Código errado: conta a tentativa; na última, o código deixa de valer.
    const errou = await this.contas[tipo].atualizarVarios(pendente, { emailVerificacaoTentativas: { increment: 1 } });
    if (errou.count === 1) {
      const bloqueou = await this.contas[tipo].atualizarVarios(
        { email: emailNorm, emailVerificadoEm: null, emailVerificacaoTentativas: { gt: limite - 1 } },
        this.verificacao.camposLimparVerificacao,
      );
      if (bloqueou.count === 1) throw new HttpError(400, CODIGO_BLOQUEADO);
    }
    throw new HttpError(400, CODIGO_INVALIDO);
  }

  /** Parceiro antigo sem e-mail vincula um endereço; nunca substitui um e-mail existente. */
  async vincularEmailDono({ login, senha, email } = {}) {
    if (typeof login !== "string" || typeof senha !== "string" || typeof email !== "string" || !emailValido(email)) {
      throw new HttpError(400, "Informe login, senha e um e-mail válido.");
    }
    this.verificacao.exigirEnvioEmail();
    const conta = await this.contas.dono.buscarPorLogin(normalizarLoginDono(login));
    if (!conta?.senha || !(await bcrypt.compare(senha, conta.senha))) throw new HttpError(401, "Login ou senha inválidos.");
    if (conta.email) throw new HttpError(409, "Esta conta já tem e-mail. Use a opção de reenviar confirmação.");
    const emailNorm = normalizarEmail(email);
    const result = await this.contas.dono.atualizarVarios(
      { id: conta.id, email: null, senha: conta.senha, authVersion: conta.authVersion },
      { email: emailNorm, emailVerificadoEm: null, authVersion: { increment: 1 }, resetToken: null, resetTokenExpiry: null },
    );
    if (result.count !== 1) throw new HttpError(409, "A conta foi atualizada. Tente novamente.");
    try {
      await this.verificacao.solicitarVerificacao({ ...conta, email: emailNorm, authVersion: conta.authVersion + 1 }, "dono");
    } catch {
      throw new HttpError(503, "E-mail vinculado, mas o envio falhou. Use a opção de reenviar confirmação.");
    }
  }
}

module.exports = VerificacaoEmailService;
