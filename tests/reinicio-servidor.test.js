// Quando o servidor reinicia (deploy ou o Render acordando), ninguém pode continuar
// logado: tokens de uma inicialização anterior são recusados nas páginas e na API.
const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'chave-local-exclusiva-dos-testes';
const { gerarTokenUsuario, gerarTokenAdmin, idInicializacao } = require('../src/utils/tokens');
const { autorizarPagina, autenticarAdmin } = require('../src/middlewares/auth');

const SEGREDO = process.env.JWT_SECRET;
const deOutraInicializacao = (payload) => jwt.sign({ ...payload, boot: 'inicializacao-anterior' }, SEGREDO, { expiresIn: '15m' });
const semInicializacao = (payload) => jwt.sign(payload, SEGREDO, { expiresIn: '15m' });

function abrir(pagina, cookies) {
  const header = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ');
  const res = { redirecionado: null, redirect(url) { this.redirecionado = url; } };
  let liberada = false;
  autorizarPagina(pagina)({ headers: { cookie: header }, query: {} }, res, () => { liberada = true; });
  return { liberada, redirecionado: res.redirecionado };
}

function chamarAdmin(token) {
  const res = { status(s) { this.codigo = s; return this; }, json() { return this; }, codigo: 200 };
  let liberado = false;
  autenticarAdmin({ headers: { authorization: `Bearer ${token}` } }, res, () => { liberado = true; });
  return { liberado, codigo: res.codigo };
}

test('todo token novo leva o id desta inicialização', () => {
  assert.equal(jwt.decode(gerarTokenUsuario({ id: 1, nome: 'C', email: 'c@x.local' })).boot, idInicializacao);
  assert.equal(jwt.decode(gerarTokenAdmin()).boot, idInicializacao);
});

test('página do cliente com cookie de antes do reinício manda para o login', () => {
  const cliente = { role: 'client', id: 1, nome: 'C', email: 'c@x.local' };
  for (const token of [deOutraInicializacao(cliente), semInicializacao(cliente)]) {
    const r = abrir('meus-agendamentos.html', { autoshine_cliente: token });
    assert.equal(r.liberada, false);
    assert.match(r.redirecionado, /^\/cadastro\.html\?mode=login/);
  }
  assert.equal(abrir('meus-agendamentos.html', { autoshine_cliente: gerarTokenUsuario(cliente) }).liberada, true);
});

test('painel do parceiro com cookie de antes do reinício manda para o login', () => {
  const token = deOutraInicializacao({ role: 'partner', donoId: 2, nome: 'P', login: 'shine' });
  const r = abrir('perfil-dono.html', { autoshine_parceiro: token });
  assert.equal(r.liberada, false);
  assert.match(r.redirecionado, /perfil=empresa&mode=login/);
});

test('API do admin recusa token de antes do reinício com 401', () => {
  assert.deepEqual(chamarAdmin(deOutraInicializacao({ role: 'admin', adminRole: true })), { liberado: false, codigo: 401 });
  assert.deepEqual(chamarAdmin(semInicializacao({ role: 'admin', adminRole: true })), { liberado: false, codigo: 401 });
  assert.equal(chamarAdmin(gerarTokenAdmin()).liberado, true);
});
