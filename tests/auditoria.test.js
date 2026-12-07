// Trilha de auditoria: toda ação de cliente, parceiro e admin vira um registro,
// sem dados sensíveis, sem travar o sistema e sem rota para alterar ou apagar.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.JWT_SECRET = 'chave-local-exclusiva-dos-testes';
const { gerarTokenUsuario, gerarTokenDono } = require('../src/utils/tokens');
const { setAuthCookie } = require('../src/middlewares/auth');
const { identificarAcao, limparDetalhes } = require('../src/utils/auditoria');
const { criarAuditoria, ipDoCliente } = require('../src/middlewares/auditoria');
const AdminAuditoriaService = require('../src/services/admin/AdminAuditoriaService');
const { limparAuditoria } = require('../src/services/limpeza-auditoria');

const espera = () => new Promise((r) => setTimeout(r, 20));

/** App mínimo com o middleware de auditoria e rotas que imitam as reais. */
async function montar(rotas, repo = { registros: [], registrar(r) { this.registros.push(r); } }) {
  const app = express();
  app.use(express.json());
  app.use(criarAuditoria({ auditoria: repo, log: { warn() {} } }));
  rotas(app);
  const server = await new Promise((r) => { const s = app.listen(0, () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const chamar = async (metodo, rota, corpo) => {
    const res = await fetch(base + rota, { method: metodo, headers: { 'Content-Type': 'application/json', 'User-Agent': 'teste' }, body: corpo ? JSON.stringify(corpo) : undefined });
    await res.text();
    await espera();
    return res.status;
  };
  return { repo, chamar, fechar: () => server.close() };
}

test('dá nome às ações e pega o id do item pela rota', () => {
  assert.deepEqual(identificarAcao('PUT', '/api/agendamentos/45/dono/cancelar'), { acao: 'Cancelamento pelo parceiro', entidade: 'Agendamento', entidadeId: 45 });
  assert.deepEqual(identificarAcao('PUT', '/api/admin/usuarios/7/bloquear'), { acao: 'Admin bloqueou cliente', entidade: 'Usuario', entidadeId: 7 });
  assert.equal(identificarAcao('PUT', '/api/admin/usuarios/7').acao, 'Admin editou cliente');
  assert.equal(identificarAcao('GET', '/api/admin/usuarios/7').acao, 'Admin consultou dados do cliente');
  // Escrita sem nome próprio também é registrada, com o nome genérico.
  assert.equal(identificarAcao('POST', '/api/rota-nova/12/x').acao, 'POST /api/rota-nova/:id/x');
  // Leituras comuns e páginas não entram (não enchem o banco).
  assert.equal(identificarAcao('GET', '/api/lojas'), null);
  assert.equal(identificarAcao('GET', '/index.html'), null);
});

test('não grava senha, token nem imagem; mascara e-mail, CPF e telefone', () => {
  const limpo = limparDetalhes({
    email: 'thalyson@gmail.com', senha: '123456', novaSenha: 'x', token: 'abc', codigoRetirada: '1234',
    cpf: '123.456.789-09', telefone: '(62) 99999-1234', fotoUrl: 'data:image/png;base64,AAAA', nome: 'Ana', observacao: 'x'.repeat(400),
  });
  assert.equal(limpo.email, 'th***@gmail.com');
  assert.equal(limpo.senha, '[oculto]');
  assert.equal(limpo.novaSenha, '[oculto]');
  assert.equal(limpo.token, '[oculto]');
  assert.equal(limpo.codigoRetirada, '[oculto]');
  assert.equal(limpo.cpf, '***8909');
  assert.equal(limpo.telefone, '***1234');
  assert.equal(limpo.fotoUrl, '[arquivo enviado]');
  assert.equal(limpo.nome, 'Ana');
  assert.ok(limpo.observacao.length <= 301);
  assert.ok(!JSON.stringify(limpo).includes('123456'));
});

test('login do cliente: registra quem entrou (pelo token) e a falha fica anônima com e-mail mascarado', async () => {
  const { repo, chamar, fechar } = await montar((app) => {
    app.post('/api/auth/login', (req, res) => {
      if (req.body.senha !== 'certa') return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      res.json({ token: gerarTokenUsuario({ id: 9, nome: 'Cliente Demo', email: 'c@x.local' }) });
    });
  });
  try {
    await chamar('POST', '/api/auth/login', { email: 'cliente@autoshine.local', senha: 'errada' });
    await chamar('POST', '/api/auth/login', { email: 'cliente@autoshine.local', senha: 'certa' });
    const [falha, ok] = repo.registros;
    assert.equal(falha.acao, 'Login do cliente');
    assert.equal(falha.sucesso, false);
    assert.equal(falha.status, 401);
    assert.equal(falha.perfil, 'anonimo');
    assert.equal(falha.detalhes.enviado.email, 'cl***@autoshine.local');
    assert.equal(falha.detalhes.enviado.senha, '[oculto]');
    assert.equal(falha.detalhes.erro, 'E-mail ou senha incorretos.');
    assert.deepEqual([ok.perfil, ok.atorId, ok.atorNome, ok.sucesso], ['cliente', 9, 'Cliente Demo', true]);
    assert.equal(ok.userAgent, 'teste');
    assert.deepEqual([ok.entidade, ok.entidadeId], ['Usuario', 9]);
  } finally { fechar(); }
});

test('login pelo Google (cookie na resposta) e ações de parceiro e admin identificam quem fez', async () => {
  const { repo, chamar, fechar } = await montar((app) => {
    app.get('/auth/google/callback', (_req, res) => { setAuthCookie(res, gerarTokenDono({ id: 3, nome: 'Shine Centro', login: 'shine' })); res.redirect('/perfil-dono.html'); });
    app.put('/api/agendamentos/:id/status', (req, res) => { req.dono = { donoId: 3, nome: 'Shine Centro' }; res.json({ ok: true }); });
    app.put('/api/admin/lojas/:id/aprovar', (req, res) => { req.admin = { role: 'admin' }; res.json({ ok: true }); });
  });
  try {
    await chamar('GET', '/auth/google/callback');
    await chamar('PUT', '/api/agendamentos/45/status', { status: 'confirmado' });
    await chamar('PUT', '/api/admin/lojas/9/aprovar');
    const [google, parceiro, admin] = repo.registros;
    assert.deepEqual([google.acao, google.perfil, google.atorId], ['Login com Google', 'parceiro', 3]);
    assert.deepEqual([parceiro.acao, parceiro.perfil, parceiro.atorNome, parceiro.entidadeId, parceiro.detalhes.enviado.status],
      ['Mudança de status do agendamento', 'parceiro', 'Shine Centro', 45, 'confirmado']);
    assert.deepEqual([admin.acao, admin.perfil, admin.entidade, admin.entidadeId], ['Admin aprovou loja', 'admin', 'Loja', 9]);
    assert.equal(repo.registros.length, 3);
  } finally { fechar(); }
});

test('falha ao gravar a auditoria não atrapalha a resposta ao usuário', async () => {
  const repoQuebrado = { registrar: () => { throw new Error('banco fora do ar'); } };
  const { chamar, fechar } = await montar((app) => {
    app.post('/api/avaliacoes', (_req, res) => res.status(201).json({ id: 1 }));
  }, repoQuebrado);
  try {
    assert.equal(await chamar('POST', '/api/avaliacoes', { nota: 5 }), 201);
  } finally { fechar(); }
});

test('consulta do admin: filtros validados, datas em horário de Brasília e paginação', async () => {
  let pedido;
  const service = new AdminAuditoriaService({ auditoria: { listar: async (p) => { pedido = p; return { registros: [], total: 120 }; } } });
  const r = await service.listar({ perfil: 'parceiro', atorId: '3', sucesso: 'false', de: '2026-12-07', ate: '2026-12-07', q: 'shine', pagina: '2' });
  assert.equal(pedido.where.perfil, 'parceiro');
  assert.equal(pedido.where.atorId, 3);
  assert.equal(pedido.where.sucesso, false);
  assert.equal(pedido.where.createdAt.gte.toISOString(), '2026-12-07T03:00:00.000Z');
  assert.equal(pedido.where.createdAt.lte.toISOString(), '2026-12-08T02:59:59.999Z');
  assert.equal(pedido.where.OR.length, 4);
  assert.deepEqual([pedido.pular, pedido.limite, r.paginas, r.pagina], [50, 50, 3, 2]);
  await assert.rejects(service.listar({ perfil: 'hacker' }), { status: 400 });
  await assert.rejects(service.listar({ de: '07/12/2026' }), { status: 400 });
});

test('admin não tem rota para alterar nem apagar a auditoria', () => {
  const fs = require('node:fs');
  const rotas = fs.readFileSync(require.resolve('../src/routes/admin.js'), 'utf8');
  const daAuditoria = rotas.split('\n').filter((l) => /router\.\w+\(["']\/auditoria/.test(l));
  assert.ok(daAuditoria.length >= 1);
  assert.ok(daAuditoria.every((l) => l.includes('router.get(')));
});

test('limpeza remove só registros mais antigos que o prazo (padrão 180 dias)', async () => {
  let limite;
  const agora = Date.parse('2026-12-07T12:00:00Z');
  await limparAuditoria({ removerAnterioresA: async (d) => { limite = d; return { count: 0 }; } }, agora);
  assert.equal(limite.toISOString(), new Date(agora - 180 * 864e5).toISOString());
});

test('IP real do usuário atrás da Cloudflare e dos proxies do Render', () => {
  assert.equal(ipDoCliente({ headers: { 'cf-connecting-ip': '177.10.20.30', 'x-forwarded-for': '177.10.20.30, 10.0.0.1' }, ip: '10.196.52.129' }), '177.10.20.30');
  assert.equal(ipDoCliente({ headers: { 'x-forwarded-for': '200.1.2.3, 10.0.0.1' }, ip: '10.0.0.1' }), '200.1.2.3');
  assert.equal(ipDoCliente({ headers: {}, ip: '127.0.0.1' }), '127.0.0.1');
});
