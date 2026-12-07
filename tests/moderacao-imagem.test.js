const test = require('node:test');
const assert = require('node:assert/strict');

// PNG 1x1 válido para passar pela validação de formato.
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const respostaSegura = {
  status: 'success',
  nudity: { sexual_activity: 0.01, sexual_display: 0.01, erotica: 0.01, suggestive_classes: { sextoy: 0.01 }, none: 0.99 },
  weapon: { classes: { firearm: 0.01, firearm_toy: 0.01, knife: 0.01 } },
  gore: { prob: 0.01 },
};

function carregarComSightengine() {
  process.env.SIGHTENGINE_API_USER = 'usuario-teste';
  process.env.SIGHTENGINE_API_SECRET = 'segredo-teste';
  delete process.env.IMAGE_MODERATION_ENABLED;
  delete require.cache[require.resolve('../src/utils/imagem')];
  const modulo = require('../src/utils/imagem');
  delete process.env.SIGHTENGINE_API_USER;
  delete process.env.SIGHTENGINE_API_SECRET;
  delete require.cache[require.resolve('../src/utils/imagem')];
  return modulo;
}

const { interpretarRespostaSightengine } = require('../src/utils/imagem');

test('Sightengine: foto comum é aprovada', () => {
  const r = interpretarRespostaSightengine(respostaSegura);
  assert.equal(r.aprovada, true);
  assert.equal(r.origem, 'sightengine');
});

test('Sightengine: nudez, arma e gore acima do limite bloqueiam', () => {
  const nudez = interpretarRespostaSightengine({ ...respostaSegura, nudity: { ...respostaSegura.nudity, sexual_display: 0.95 } });
  assert.equal(nudez.bloqueada, true);
  assert.ok(nudez.categorias.includes('sexual'));

  const arma = interpretarRespostaSightengine({ ...respostaSegura, weapon: { classes: { firearm: 0.97, knife: 0.01 } } });
  assert.equal(arma.bloqueada, true);
  assert.ok(arma.categorias.includes('weapon'));

  const gore = interpretarRespostaSightengine({ ...respostaSegura, gore: { prob: 0.9 } });
  assert.equal(gore.bloqueada, true);
});

test('Sightengine: arma de brinquedo e roupa de praia não bloqueiam', () => {
  const r = interpretarRespostaSightengine({
    ...respostaSegura,
    nudity: { ...respostaSegura.nudity, suggestive_classes: { bikini: 0.99, sextoy: 0.01 } },
    weapon: { classes: { firearm: 0.01, firearm_toy: 0.99, knife: 0.01 } },
  });
  assert.equal(r.aprovada, true);
});

test('Sightengine: resposta de erro vira exceção (cai na validação local)', () => {
  assert.throws(() => interpretarRespostaSightengine({ status: 'failure', error: { type: 'credentials_error', code: 1 } }), /credentials_error/);
});

test('moderarImagemUpload envia a imagem ao Sightengine e bloqueia conteúdo impróprio', async (t) => {
  const { moderarImagemUpload, prepararImagemUpload, exigirImagemPermitida } = carregarComSightengine();
  const chamadas = [];
  t.mock.method(global, 'fetch', async (url, opcoes) => {
    chamadas.push({ url, corpo: opcoes.body });
    return { ok: true, status: 200, json: async () => ({ ...respostaSegura, weapon: { classes: { firearm: 0.99 } } }) };
  });
  const upload = prepararImagemUpload({ imagem: PNG_1X1, nomeArquivo: 'foto.png', escopo: 'loja' });
  const r = await moderarImagemUpload(upload);
  assert.equal(r.bloqueada, true);
  assert.equal(chamadas[0].url, 'https://api.sightengine.com/1.0/check.json');
  assert.equal(chamadas[0].corpo.get('models'), 'nudity-2.1,weapon,gore-2.0');
  assert.equal(chamadas[0].corpo.get('api_user'), 'usuario-teste');
  assert.ok(chamadas[0].corpo.get('media') instanceof Blob);
  await assert.rejects(() => exigirImagemPermitida(upload), (err) => err.status === 422);
});

test('moderarImagemUpload: Sightengine fora do ar não impede o upload (validação local)', async (t) => {
  const { moderarImagemUpload, prepararImagemUpload } = carregarComSightengine();
  t.mock.method(global, 'fetch', async () => { throw new Error('rede indisponível'); });
  t.mock.method(console, 'warn', () => {});
  const r = await moderarImagemUpload(prepararImagemUpload({ imagem: PNG_1X1 }));
  assert.equal(r.aprovada, true);
  assert.equal(r.origem, 'fallback-local');
});

// Todo campo que recebe imagem passa pela moderação: link externo não entra sem ela.
test('imagemModerada: aceita só imagens do sistema ou já salvas; recusa link externo', async () => {
  const { imagemModerada, imagemDoSistema } = require('../src/utils/imagem');
  assert.equal(imagemDoSistema('assets/uploads/loja-1-ab.png'), true);
  assert.equal(imagemDoSistema('assets/img/shops/a.jpg'), true);
  assert.equal(imagemDoSistema('assets/uploads/../segredo.png'), false);
  assert.equal(imagemDoSistema('https://exemplo.com/a.png'), false);
  assert.equal(await imagemModerada(''), '');
  assert.equal(await imagemModerada('assets/uploads/x.png'), 'assets/uploads/x.png');
  assert.equal(await imagemModerada('https://images.unsplash.com/a', { anteriores: ['https://images.unsplash.com/a'] }), 'https://images.unsplash.com/a');
  await assert.rejects(imagemModerada('https://exemplo.com/a.png'), (e) => e.status === 400 && /moderação/.test(e.message));
});

test('loja: foto nova passa pela moderação; foto que já estava salva continua aceita', async () => {
  const LojaService = require('../src/services/LojaService');
  const moderadas = [];
  const imagemModerada = async (valor, { anteriores }) => {
    moderadas.push(valor);
    if (anteriores.includes(valor)) return valor;
    if (valor.startsWith('data:')) return 'assets/uploads/loja-ok.png';
    throw Object.assign(new Error('Envie a imagem pelo botão de upload: links externos não passam pela moderação de conteúdo.'), { status: 400 });
  };
  const svc = new LojaService({ lojas: {}, imagemModerada });
  const atual = { fotoUrl: 'https://images.unsplash.com/antiga', capaUrl: null, fotosAdicionais: 'assets/uploads/a.png' };
  const r = await svc.fotosModeradas({ fotoUrl: 'https://images.unsplash.com/antiga', capaUrl: 'data:image/png;base64,AAAA', fotosAdicionais: ['assets/uploads/a.png'] }, atual);
  assert.equal(r.fotoUrl, 'https://images.unsplash.com/antiga');
  assert.equal(r.capaUrl, 'assets/uploads/loja-ok.png');
  assert.deepEqual(r.fotosAdicionais, ['assets/uploads/a.png']);
  await assert.rejects(svc.fotosModeradas({ fotosAdicionais: ['https://exemplo.com/x.png'] }, atual), /moderação/);
  assert.ok(moderadas.length >= 4);
});

test('avaliação: foto bloqueada pela moderação impede a avaliação; aprovada vira arquivo', async () => {
  const AvaliacaoService = require('../src/services/AvaliacaoService');
  const criadas = [];
  const base = {
    avaliacoes: { buscarDoUsuarioNaLoja: async () => null, criar: async (d) => { criadas.push(d); return { id: 1, ...d }; } },
    lojas: { buscarDisponivel: async () => ({ id: 5 }) },
    agendamentos: { buscarPrimeiro: async () => ({ id: 9 }) },
  };
  const bloqueia = new AvaliacaoService({ ...base, imagemModerada: async () => { throw Object.assign(new Error('Upload bloqueado: a imagem viola a politica de conteudo.'), { status: 422 }); } });
  await assert.rejects(bloqueia.criar(3, { lojaId: 5, nota: 5, comentario: 'Comentário ok', fotoUrl: PNG_1X1 }), (e) => e.status === 422);
  assert.equal(criadas.length, 0);
  const aprova = new AvaliacaoService({ ...base, imagemModerada: async () => 'assets/uploads/avaliacao-1.png' });
  await aprova.criar(3, { lojaId: 5, nota: 5, comentario: 'Comentário ok', fotoUrl: PNG_1X1 });
  assert.equal(criadas[0].fotoUrl, 'assets/uploads/avaliacao-1.png');
});

test('defesa da denúncia: anexo de imagem bloqueado não é gravado; PDF não vai para a moderação', async () => {
  const DefesaDenunciaService = require('../src/services/DefesaDenunciaService');
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'defesa-'));
  const moderados = [];
  const svc = new DefesaDenunciaService({
    denuncias: { buscarDeLojaDoDono: async () => ({ id: 1, status: 'aguardando_defesa', lojaId: 2 }) },
    notificacoes: {}, pastaUploads: pasta,
    moderarAnexo: async (file) => { moderados.push(file.mimetype); throw Object.assign(new Error('Upload bloqueado: a imagem viola a politica de conteudo.'), { status: 422 }); },
  });
  const png = { mimetype: 'image/png', originalname: 'a.png', buffer: Buffer.from(PNG_1X1.split(',')[1], 'base64') };
  const pdf = { mimetype: 'application/pdf', originalname: 'b.pdf', buffer: Buffer.from('%PDF-1.4 teste') };
  await assert.rejects(svc.responder(7, 1, 'Justificativa longa o suficiente aqui', [pdf, png]), (e) => e.status === 422);
  assert.deepEqual(moderados, ['image/png']);
  assert.deepEqual(fs.readdirSync(pasta), []);
});
