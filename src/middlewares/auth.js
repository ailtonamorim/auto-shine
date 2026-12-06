const jwt = require("jsonwebtoken");
const prisma = require("../config/database");
const { jwtSecret, daInicializacaoAtual } = require("../utils/tokens");
const { duracaoSessaoMs } = require("../config/env");

// Um cookie por perfil: o login de parceiro ou admin não substitui o do cliente
// aberto em outra aba do mesmo navegador (e vice-versa).
const COOKIE_POR_PAPEL = { client: "autoshine_cliente", partner: "autoshine_parceiro", admin: "autoshine_admin" };
// Cookie único das versões anteriores: ainda vale para o papel do token que ele traz.
const cookieLegado = "autoshine_auth";
const authCookieName = COOKIE_POR_PAPEL.client;
const protectedClientPages = new Set(["agendamento.html", "favoritos.html", "meus-agendamentos.html", "perfil-usuario.html"]);
const protectedPartnerPages = new Set(["perfil-dono.html"]);

// Papel do token (Diego): tokens novos trazem "role"; tokens antigos são reconhecidos pelos campos.
function papelDoToken(payload) {
  if (payload?.role === "client" && payload.id) return "client";
  if (payload?.role === "partner" && payload.donoId) return "partner";
  if (payload?.role === "admin" && payload.adminRole) return "admin";
  if (!payload?.role) {
    if (payload?.adminRole) return "admin";
    if (payload?.donoId) return "partner";
    if (payload?.id) return "client";
  }
  return null;
}

function opcoesCookie() {
  return { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" };
}

function setAuthCookie(res, token) {
  const papel = papelDoToken(jwt.decode(token));
  if (!COOKIE_POR_PAPEL[papel]) return;
  res.cookie(COOKIE_POR_PAPEL[papel], token, { ...opcoesCookie(), maxAge: duracaoSessaoMs() });
}

/** Logout: encerra só o perfil informado; sem perfil, encerra todos (comportamento antigo). */
function clearAuthCookie(res, papel) {
  const { httpOnly, sameSite, path } = opcoesCookie();
  const papeis = COOKIE_POR_PAPEL[papel] ? [papel] : Object.keys(COOKIE_POR_PAPEL);
  papeis.forEach((p) => res.clearCookie(COOKIE_POR_PAPEL[p], { httpOnly, sameSite, path }));
  res.clearCookie(cookieLegado, { httpOnly, sameSite, path });
}

function lerCookies(req) {
  const cookies = {};
  String(req.headers.cookie || "").split(";").forEach((parte) => {
    const i = parte.indexOf("=");
    if (i > 0) cookies[parte.slice(0, i).trim()] = parte.slice(i + 1).trim();
  });
  return cookies;
}

function papelDoCookie(valor) {
  if (!valor) return null;
  try {
    const payload = jwt.verify(decodeURIComponent(valor), jwtSecret);
    return daInicializacaoAtual(payload) ? papelDoToken(payload) : null;
  } catch { return null; }
}

// O cookie só decide o acesso às páginas. As APIs continuam exigindo o token
// no cabeçalho e conferindo versão do login, e-mail confirmado e bloqueio (contaAtual).
function temSessaoDoPapel(req, papel) {
  const cookies = lerCookies(req);
  return papelDoCookie(cookies[COOKIE_POR_PAPEL[papel]]) === papel || papelDoCookie(cookies[cookieLegado]) === papel;
}

// Cada página confere só o cookie do perfil que ela exige. Uma página de cliente
// nunca manda para o painel do parceiro (nem o contrário), mesmo com os dois logados.
function autorizarPagina(page) {
  return (req, res, next) => {
    if (protectedClientPages.has(page)) {
      if (temSessaoDoPapel(req, "client")) return next();
      return res.redirect(`/cadastro.html?mode=login&next=${encodeURIComponent(`/${page}`)}`);
    }
    if (protectedPartnerPages.has(page)) {
      if (temSessaoDoPapel(req, "partner")) return next();
      return res.redirect(`/cadastro.html?perfil=empresa&mode=login&next=${encodeURIComponent(`/${page}`)}`);
    }
    // Páginas públicas, de login e os painéis com tela de login própria (admin e
    // cadastro-dono) abrem sempre; os dados de cada painel exigem o token do papel.
    return next();
  };
}

function lerToken(req) {
  const auth = req.headers.authorization;
  if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return null;
  try {
    const payload = jwt.verify(auth.slice(7), jwtSecret);
    // Token de antes do último reinício do servidor: a sessão acabou.
    return daInicializacaoAtual(payload) ? payload : null;
  } catch { return null; }
}

// Bloqueio e suspensão feitos pelo admin (vindos do projeto dos colegas).
function motivoBloqueio(conta, dono) {
  if (conta.bloqueado) return dono ? "Conta de parceiro bloqueada. Entre em contato com o suporte." : "Conta de usuário bloqueada. Entre em contato com o suporte.";
  if (conta.suspensoAte && conta.suspensoAte > new Date()) {
    return `${dono ? "Conta de parceiro suspensa" : "Conta suspensa"} até ${conta.suspensoAte.toLocaleDateString("pt-BR")}.`;
  }
  return null;
}

async function contaAtual(payload, tipo) {
  const dono = tipo === "dono";
  const id = dono ? payload.donoId : payload.id;
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const conta = await prisma[dono ? "dono" : "usuario"].findUnique({
    where: { id }, select: dono
      ? { id: true, nome: true, login: true, authVersion: true, emailVerificadoEm: true, email: true, bloqueado: true, suspensoAte: true }
      : { id: true, nome: true, email: true, authVersion: true, emailVerificadoEm: true, bloqueado: true, suspensoAte: true },
  });
  // JWTs anteriores à migration equivalem à versão inicial (zero).
  if (!conta || !conta.email || !conta.emailVerificadoEm || (payload.authVersion ?? 0) !== conta.authVersion) return null;
  const bloqueio = motivoBloqueio(conta, dono);
  if (bloqueio) throw Object.assign(new Error(bloqueio), { status: 403, code: "CONTA_BLOQUEADA" });
  return { ...payload, nome: conta.nome, ...(dono ? { login: conta.login } : { email: conta.email }) };
}

function falhaVerificacao(res, err) {
  if (err?.code === "CONTA_BLOQUEADA") return res.status(403).json({ error: err.message, code: err.code });
  return res.status(503).json({ error: "Não foi possível verificar sua sessão. Tente novamente." });
}

function sessaoInvalida(res) {
  return res.status(401).json({ error: "Sua sessão expirou ou foi encerrada. Faça login novamente.", code: "SESSAO_INVALIDA" });
}

function autenticarConta(tipo) {
  return async (req, res, next) => {
    const payload = lerToken(req);
    if (!payload) return sessaoInvalida(res);
    if (papelDoToken(payload) !== (tipo === "dono" ? "partner" : "client")) {
      return res.status(403).json({ error: "Token sem permissão para esta conta." });
    }
    try {
      const atual = await contaAtual(payload, tipo);
      if (!atual) return sessaoInvalida(res);
      req[tipo] = atual;
    } catch (err) {
      return falhaVerificacao(res, err);
    }
    return next();
  };
}
const autenticarDono = autenticarConta("dono");
const autenticarUsuario = autenticarConta("usuario");

function autenticarAdmin(req, res, next) {
  const payload = lerToken(req);
  if (!payload) return sessaoInvalida(res);
  if (papelDoToken(payload) !== "admin") return res.status(403).json({ error: "Acesso restrito a administradores." });
  req.admin = payload;
  return next();
}

async function tentarAutenticarUsuario(req, res, next) {
  const payload = lerToken(req);
  if (papelDoToken(payload) === "client") {
    try {
      const atual = await contaAtual(payload, "usuario");
      if (atual) req.usuario = atual;
    } catch (err) {
      // Rotas públicas seguem sem usuário quando a conta está bloqueada.
      if (err?.code !== "CONTA_BLOQUEADA") return falhaVerificacao(res, err);
    }
  }
  return next();
}

async function autenticarUpload(req, res, next) {
  const payload = lerToken(req);
  if (!payload) return sessaoInvalida(res);
  const role = papelDoToken(payload);
  if (!role) return res.status(403).json({ error: "Token sem permissão para upload." });
  try {
    const atual = role === "admin" ? payload : await contaAtual(payload, role === "partner" ? "dono" : "usuario");
    if (!atual) return sessaoInvalida(res);
    req.uploadUser = atual;
  } catch (err) {
    return falhaVerificacao(res, err);
  }
  return next();
}
module.exports = {
  authCookieName,
  papelDoToken,
  setAuthCookie,
  clearAuthCookie,
  autorizarPagina,
  autenticarDono,
  autenticarUsuario,
  autenticarAdmin,
  tentarAutenticarUsuario,
  autenticarUpload,
};
