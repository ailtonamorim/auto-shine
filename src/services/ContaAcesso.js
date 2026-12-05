const HttpError = require("../core/HttpError");

/** Regras de acesso comuns a clientes e parceiros (bloqueio e suspensão pelo admin). */
const ContaAcesso = {
  bloqueadaOuSuspensa(conta, agora = new Date()) {
    return Boolean(conta.bloqueado || (conta.suspensoAte && conta.suspensoAte > agora));
  },

  /** Lança 403 com a mensagem certa para cliente ou parceiro bloqueado/suspenso. */
  exigirLiberada(conta, { parceiro = false } = {}) {
    if (conta.bloqueado) {
      throw new HttpError(403, parceiro ? "Conta de parceiro bloqueada. Entre em contato com o suporte." : "Conta bloqueada. Entre em contato com o suporte.");
    }
    if (conta.suspensoAte && conta.suspensoAte > new Date()) {
      throw new HttpError(403, `${parceiro ? "Conta de parceiro suspensa" : "Conta suspensa"} até ${conta.suspensoAte.toLocaleDateString("pt-BR")}.`);
    }
  },

  /** Conta criada pelo Google não tem senha local. */
  exigirSenhaLocal(conta) {
    if (!conta.senha) throw new HttpError(400, "Esta conta usa login com Google. Clique em 'Entrar com Google'.");
  },
};

module.exports = ContaAcesso;
