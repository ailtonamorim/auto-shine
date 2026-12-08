// Sessões de cliente, parceiro e admin no mesmo navegador não podem se misturar:
// uma aba de cliente nunca pode cair no painel do parceiro logado em outra aba.
const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = 'chave-local-exclusiva-dos-testes';
const { gerarTokenUsuario, gerarTokenDono, gerarTokenAdmin } = require('../src/utils/tokens');
const { setAuthCookie, clearAuthCookie, autorizarPagina } = require('../src/middlewares/auth');

const cliente = gerarTokenUsuario({ id: 1, nome: 'Cliente', email: 'c@x.local' });
const parceiro = gerarTokenDono({ id: 2, nome: 'Parceiro', login: 'shine' });
const admin = gerarTokenAdmin();

function respostaFalsa() {
  const r = { cookies: {}, limpos: [], redirecionado: null };
  r.cookie = (nome, valor) => { r.cookies[nome] = valor; };
  r.clearCookie = (nome) => { r.limpos.push(nome); };
  r.redirect = (url) => { r.redirecionado = url; };
  return r;
}

function abrir(pagina, cookies) {
  const header = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  const res = respostaFalsa();
  let liberada = false;
  autorizarPagina(pagina)({ headers: { cookie: header }, query: {} }, res, () => { liberada = true; });
  return { liberada, redirecionado: res.redirecionado };
}

test('cada perfil grava o próprio cookie, sem sobrescrever o dos outros', () => {
  const res = respostaFalsa();
  setAuthCookie(res, cliente);
  setAuthCookie(res, parceiro);
  setAuthCookie(res, admin);
  assert.equal(res.cookies.autoshine_cliente_1, cliente);
  assert.equal(res.cookies.autoshine_parceiro_2, parceiro);
  assert.equal(res.cookies.autoshine_admin, admin);
});

// Dois clientes em abas diferentes do mesmo navegador: cada conta tem o próprio cookie.
const outroCliente = gerarTokenUsuario({ id: 7, nome: 'Outro', email: 'o@x.local' });

test('dois clientes no mesmo navegador gravam cookies separados', () => {
  const res = respostaFalsa();
  setAuthCookie(res, cliente);
  setAuthCookie(res, outroCliente);
  assert.equal(res.cookies.autoshine_cliente_1, cliente);
  assert.equal(res.cookies.autoshine_cliente_7, outroCliente);
});

test('logout de um cliente apaga só o cookie da conta dele; o outro cliente continua com acesso', () => {
  const res = respostaFalsa();
  clearAuthCookie(res, 'client', { contaId: '7' });
  assert.ok(res.limpos.includes('autoshine_cliente_7'));
  assert.ok(!res.limpos.includes('autoshine_cliente_1'));
  assert.equal(abrir('meus-agendamentos.html', { autoshine_cliente_1: cliente }).liberada, true);
});

test('logout sem informar a conta encerra todos os clientes do navegador', () => {
  const res = respostaFalsa();
  const req = { headers: { cookie: `autoshine_cliente_1=${cliente}; autoshine_cliente_7=${outroCliente}; autoshine_parceiro_2=${parceiro}` } };
  clearAuthCookie(res, 'client', { req });
  assert.ok(res.limpos.includes('autoshine_cliente_1') && res.limpos.includes('autoshine_cliente_7'));
  assert.ok(!res.limpos.includes('autoshine_parceiro_2'));
});

test('cliente e parceiro logados no mesmo navegador: "Meus agendamentos" abre a página do cliente', () => {
  const r = abrir('meus-agendamentos.html', { autoshine_cliente: cliente, autoshine_parceiro: parceiro });
  assert.equal(r.liberada, true);
  assert.equal(r.redirecionado, null);
});

test('páginas de cliente nunca redirecionam para o painel do parceiro ou do admin', () => {
  const paginas = ['index.html', 'servicos.html', 'mapa.html', 'perfil.html', 'agendamento.html', 'favoritos.html', 'meus-agendamentos.html', 'perfil-usuario.html', 'cadastro.html'];
  for (const pagina of paginas) {
    const r = abrir(pagina, { autoshine_parceiro: parceiro, autoshine_admin: admin });
    assert.ok(!String(r.redirecionado || '').includes('cadastro-dono'), `${pagina} levou ao painel do parceiro`);
    assert.ok(!String(r.redirecionado || '').includes('admin'), `${pagina} levou ao painel do admin`);
  }
});

test('página protegida de cliente com só o parceiro logado pede o login de cliente', () => {
  const r = abrir('meus-agendamentos.html', { autoshine_parceiro: parceiro });
  assert.equal(r.liberada, false);
  assert.match(r.redirecionado, /^\/cadastro\.html\?mode=login&next=/);
  assert.doesNotMatch(r.redirecionado, /perfil=empresa/);
});

test('página do parceiro exige o cookie de parceiro, não o de cliente', () => {
  const soCliente = abrir('perfil-dono.html', { autoshine_cliente: cliente });
  assert.equal(soCliente.liberada, false);
  assert.match(soCliente.redirecionado, /perfil=empresa/);
  assert.equal(abrir('perfil-dono.html', { autoshine_parceiro: parceiro }).liberada, true);
});

test('cookie com token de outro papel não vale (ex.: token de cliente no cookie de parceiro)', () => {
  assert.equal(abrir('perfil-dono.html', { autoshine_parceiro: cliente }).liberada, false);
  assert.equal(abrir('meus-agendamentos.html', { autoshine_cliente: parceiro }).liberada, false);
});

test('cookie antigo (autoshine_auth) continua valendo só para o papel do token', () => {
  assert.equal(abrir('meus-agendamentos.html', { autoshine_auth: cliente }).liberada, true);
  assert.equal(abrir('perfil-dono.html', { autoshine_auth: cliente }).liberada, false);
});

test('logout de um perfil limpa só o cookie dele', () => {
  const res = respostaFalsa();
  clearAuthCookie(res, 'client');
  assert.ok(res.limpos.includes('autoshine_cliente'));
  assert.ok(!res.limpos.includes('autoshine_parceiro'));
  assert.ok(!res.limpos.includes('autoshine_admin'));
});
