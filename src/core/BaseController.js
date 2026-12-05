const HttpError = require("./HttpError");

/**
 * Base dos controllers: concentra o tratamento de erros das ações HTTP.
 *
 * Cada ação é registrada com `this.acao(fn, opcoes)`. Um HttpError lançado pelo
 * service vira a resposta correspondente; qualquer outro erro vira a mensagem
 * padrão da ação (opcoes.erro), preservando o contrato atual da API.
 */
class BaseController {
  /**
   * @param {Function} fn ação (req, res, next)
   * @param {object} [opcoes]
   * @param {string} [opcoes.erro] mensagem para erros inesperados
   * @param {number} [opcoes.status] status para erros inesperados (padrão 500)
   * @param {string|boolean} [opcoes.log] registra erros inesperados no console (texto = prefixo)
   * @param {boolean} [opcoes.statusDoErro] respeita `err.status` de erros vindos de utilitários
   * @param {boolean} [opcoes.exporMensagem] usa `err.message` como mensagem do erro inesperado
   * @param {Function} [opcoes.tratar] (err) => [status, corpo] | undefined, para casos específicos
   */
  acao(fn, opcoes = {}) {
    return async (req, res, next) => {
      try {
        await fn.call(this, req, res, next);
      } catch (err) {
        this.tratarErro(res, err, opcoes);
      }
    };
  }

  tratarErro(res, err, { erro = "Erro interno.", status = 500, log, statusDoErro = false, exporMensagem = false, tratar } = {}) {
    if (tratar) {
      const resposta = tratar(err);
      if (resposta) return res.status(resposta[0]).json(resposta[1]);
    }
    if (err instanceof HttpError) return res.status(err.status).json(err.corpo);
    if (statusDoErro && err?.status) return res.status(err.status).json({ error: err.message });
    if (log) typeof log === "string" ? console.error(log, err) : console.error(err);
    return res.status(status).json({ error: exporMensagem ? (err?.message || erro) : erro });
  }

  /** Converte um parâmetro de rota em número (mesma regra usada antes: Number(valor)). */
  static numero(valor) {
    return Number(valor);
  }
}

module.exports = BaseController;
