const crypto = require("crypto");
const HttpError = require("../../core/HttpError");

const CREDENCIAIS_INVALIDAS = "Login ou senha incorretos.";

/** Login do administrador com as credenciais do ambiente (ADMIN_LOGIN / ADMIN_SENHA). */
class AdminAuthService {
  constructor({ login, senha, gerarToken }) {
    this.login = login;
    this.senha = senha;
    this.gerarToken = gerarToken;
  }

  /** Comparação em tempo constante, para não vazar pelo tempo de resposta quanto da senha acertou. */
  entrar({ login, senha } = {}) {
    if (!login || !senha) throw new HttpError(401, CREDENCIAIS_INVALIDAS);
    try {
      const loginOk = crypto.timingSafeEqual(Buffer.from(login), Buffer.from(this.login));
      const senhaOk = crypto.timingSafeEqual(Buffer.from(senha), Buffer.from(this.senha));
      if (!loginOk || !senhaOk) throw new HttpError(401, CREDENCIAIS_INVALIDAS);
    } catch {
      throw new HttpError(401, CREDENCIAIS_INVALIDAS);
    }
    return this.gerarToken();
  }
}

module.exports = AdminAuthService;
