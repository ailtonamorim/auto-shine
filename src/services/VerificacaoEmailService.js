const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const { normalizarEmail, emailValido, normalizarLoginDono } = require("../utils/validators");
const { hashTokenRecuperacao } = require("../utils/senha");

const TIPOS_CONTA = ["usuario", "dono"];
const LINK_INVALIDO = { code: "EMAIL_TOKEN_INVALIDO", error: "Link inválido, expirado ou já utilizado. Solicite um novo link de confirmação." };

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

  /** Consome o link uma única vez; também invalida sessões e links de senha anteriores. */
  async confirmar({ token, tipo } = {}) {
    if (!TIPOS_CONTA.includes(tipo) || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, LINK_INVALIDO);
    const result = await this.contas[tipo].atualizarVarios({
      emailVerificacaoToken: hashTokenRecuperacao(token), emailVerificadoEm: null,
      emailVerificacaoExpiraEm: { gt: new Date() },
    }, {
      emailVerificadoEm: new Date(), ...this.verificacao.camposLimparVerificacao,
      resetToken: null, resetTokenExpiry: null, authVersion: { increment: 1 },
    });
    if (result.count !== 1) throw new HttpError(400, LINK_INVALIDO);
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
