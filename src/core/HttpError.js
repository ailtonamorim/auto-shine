/**
 * Erro de regra de negócio com status HTTP.
 * Os services lançam HttpError e os controllers o convertem na resposta JSON,
 * sem que a camada de negócio precise conhecer o objeto `res` do Express.
 */
class HttpError extends Error {
  /**
   * @param {number} status código HTTP da resposta
   * @param {string|object} corpo mensagem (vira { error }) ou o corpo JSON completo
   * @param {object} [extras] campos adicionais do corpo (ex.: { code })
   */
  constructor(status, corpo, extras = {}) {
    super(typeof corpo === "string" ? corpo : corpo?.error || "Erro");
    this.name = "HttpError";
    this.status = status;
    this.corpoBase = typeof corpo === "string" ? { error: corpo } : { ...corpo };
    Object.assign(this, extras);
    this.extras = extras;
  }

  /** Corpo JSON enviado ao cliente. `code` atribuído depois (Object.assign) também é incluído. */
  get corpo() {
    const corpo = { ...this.corpoBase, ...this.extras };
    if (this.code !== undefined && corpo.code === undefined) corpo.code = this.code;
    return corpo;
  }
}

module.exports = HttpError;
