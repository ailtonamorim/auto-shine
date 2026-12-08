const test = require('node:test');
const assert = require('node:assert/strict');
const { contemTextoImproprio, palavraImpropria } = require('../public/assets/js/texto-improprio');
const { campoImproprio, bloquearTextoImproprio } = require('../src/middlewares/texto-improprio');

test('bloqueia palavrões, com acento, maiúsculas, letras repetidas e troca por números', () => {
  for (const texto of ['Que PORRA de atendimento', 'serviço de merda', 'Caralhooo', 'p0rr4 nenhuma', 'filho da puta', 'vai tomar no cu', 'Desgraçado', 'f0d4-se']) {
    assert.ok(contemTextoImproprio(texto), texto);
  }
});

test('não bloqueia palavras comuns que contêm os mesmos trechos', () => {
  for (const texto of ['Computador e disputa', 'Escuta, o carro ficou ótimo', 'Lavagem com cera de carnaúba', 'Recomendo, preço justo: R$ 50,00', 'Fui atendido pelo Pedro às 10h30', 'O veado e a piranha do aquário', 'Arrombaram meu carro no estacionamento', 'Excelente! Nota 10']) {
    assert.equal(palavraImpropria(texto), null, texto);
  }
});

test('middleware confere todos os textos do corpo e ignora senha, e-mail, links e imagens', () => {
  assert.equal(campoImproprio({ nome: 'Ana', comentario: 'ótimo serviço' }), null);
  assert.equal(campoImproprio({ comentario: 'que merda' }), 'comentario');
  assert.equal(campoImproprio({ servicos: [{ nome: 'Lavagem', descricao: 'porra' }] }), 'servicos[0].descricao');
  assert.equal(campoImproprio({ senha: 'Merda@123', email: 'porra@x.com', fotoUrl: 'https://x/merda.png' }), null);

  const resposta = () => { const r = { codigo: 200, corpo: null }; r.status = (c) => { r.codigo = c; return r; }; r.json = (b) => { r.corpo = b; return r; }; return r; };
  let seguiu = false;
  const res1 = resposta();
  bloquearTextoImproprio({ method: 'POST', path: '/api/avaliacoes', body: { comentario: 'atendimento de merda' } }, res1, () => { seguiu = true; });
  assert.equal(res1.codigo, 400); assert.equal(seguiu, false); assert.equal(res1.corpo.campo, 'comentario');

  seguiu = false;
  bloquearTextoImproprio({ method: 'PUT', path: '/api/admin/lojas/1', body: { motivo: 'merda' } }, resposta(), () => { seguiu = true; });
  assert.equal(seguiu, true, 'admin modera o conteúdo e não é bloqueado');

  seguiu = false;
  bloquearTextoImproprio({ method: 'GET', path: '/api/lojas', body: {} }, resposta(), () => { seguiu = true; });
  assert.equal(seguiu, true);
});
