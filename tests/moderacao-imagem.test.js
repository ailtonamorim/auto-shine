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
