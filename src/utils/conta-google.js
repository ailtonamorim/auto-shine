const prisma = require("../config/database");
const { normalizarEmail, emailValido, normalizarCnpj, cnpjTemDigitoValido } = require("./validators");
const { camposLimparVerificacao } = require("./verificacao-email");

/** Erro do login Google com um código que o serviço traduz em mensagem para a tela. */
function erroGoogle(codigo) {
  return Object.assign(new Error(codigo), { codigoGoogle: codigo });
}

/**
 * Encontra ou cria a conta Google do perfil pedido (usuario = cliente, dono = parceiro).
 * - criar=false: só entra em conta que já existe; sem conta, lança GOOGLE_SEM_CONTA.
 * - Um e-mail pertence a um só perfil: não cria parceiro com e-mail de cliente, nem o contrário.
 * - Parceiro novo pode informar CNPJ (opcional); se informar, precisa ser válido e ainda não cadastrado.
 */
async function obterContaGoogle(user, tipo, { criar = true, cnpj = null } = {}) {
  const email = normalizarEmail(user.email);
  if (!user.id || user.emailVerified !== true || !emailValido(email)) throw new Error("GOOGLE_EMAIL_NAO_VERIFICADO");
  return prisma.$transaction(async tx => {
    const model = tx[tipo];
    let conta = await model.findUnique({ where: { googleId: user.id } });
    if (conta?.email && conta.email !== email) throw new Error("GOOGLE_EMAIL_DIFERENTE");
    if (!conta) conta = await model.findUnique({ where: { email } });
    if (conta?.googleId && conta.googleId !== user.id) throw new Error("GOOGLE_CONTA_DIFERENTE");
    if (conta) {
      if (conta.emailVerificadoEm && conta.googleId === user.id) return conta;
      // Não preserva uma senha cadastrada por terceiro antes da prova de posse.
      const result = await model.updateMany({ where: { id: conta.id, email: conta.email, googleId: conta.googleId, authVersion: conta.authVersion }, data: {
        email, googleId: user.id, emailVerificadoEm: new Date(), ...camposLimparVerificacao,
        ...(!conta.emailVerificadoEm ? { senha: null } : {}),
        resetToken: null, resetTokenExpiry: null, authVersion: { increment: 1 },
      } });
      if (result.count !== 1) throw new Error("GOOGLE_CONTA_ATUALIZADA");
      return model.findUnique({ where: { id: conta.id } });
    }

    const outroPerfil = tipo === "dono" ? tx.usuario : tx.dono;
    if (await outroPerfil.findUnique({ where: { email } })) throw erroGoogle(tipo === "dono" ? "EMAIL_DE_CLIENTE" : "EMAIL_DE_PARCEIRO");
    if (!criar) throw erroGoogle("SEM_CONTA");

    const data = { nome: user.name || email.split("@")[0], email, googleId: user.id, emailVerificadoEm: new Date() };
    if (tipo === "dono") {
      // CNPJ opcional: cada loja informa o seu ao ser cadastrada.
      const cnpjNorm = normalizarCnpj(cnpj || "");
      if (cnpjNorm) {
        if (!cnpjTemDigitoValido(cnpjNorm)) throw erroGoogle("CNPJ_INVALIDO");
        if (await model.findFirst({ where: { cnpj: cnpjNorm } })) throw erroGoogle("CNPJ_EM_USO");
        data.cnpj = cnpjNorm;
      }
      const base = email.split("@")[0].replace(/[^a-z0-9._-]/g, "").slice(0, 20) || "parceiro";
      let login = base, i = 1;
      while (await model.findUnique({ where: { login } })) login = `${base}${i++}`;
      data.login = login;
    }
    return model.create({ data });
  });
}
module.exports = { obterContaGoogle };
