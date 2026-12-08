// Ajustes pedidos no checklist de testes de 08/12: dados únicos no cadastro, denúncia
// e avaliação, avisos das ações do admin e consulta do CNPJ da loja.
const test = require("node:test");
const assert = require("node:assert/strict");
const ClienteAuthService = require("../src/services/ClienteAuthService");
const AvaliacaoService = require("../src/services/AvaliacaoService");
const DenunciaService = require("../src/services/DenunciaService");
const AvisosAdmin = require("../src/services/admin/avisos-admin");
const LojaService = require("../src/services/LojaService");
const { montarEmailNotificacao } = require("../src/services/notificacao-email");

const CPF = "52998224725";

function clientes(existentes = []) {
  return {
    usuarios: {
      async buscarOutroCom(campo, valor) { return existentes.find((u) => u[campo] === valor) || null; },
      async criar(data) { return { id: 9, ...data }; },
    },
    donos: { async buscarPorEmail() { return null; } },
    verificacao: { exigirEnvioEmail() {} },
    gerarToken: () => "t",
  };
}
const cadastro = { nome: "Ana", email: "ana@example.test", cpf: CPF, telefone: "(62) 98233-2727", senha: "Senha123" };

test("cadastro de cliente recusa telefone já usado por outro cliente", async () => {
  const servico = new ClienteAuthService(clientes([{ telefone: "62982332727" }]));
  await assert.rejects(servico.cadastrar(cadastro), (err) => err.status === 409 && /telefone/i.test(err.message));
});

test("cadastro de cliente recusa CPF e e-mail repetidos, cada um com a sua mensagem", async () => {
  await assert.rejects(new ClienteAuthService(clientes([{ cpf: CPF }])).cadastrar(cadastro), /CPF/);
  await assert.rejects(new ClienteAuthService(clientes([{ email: "ana@example.test" }])).cadastrar(cadastro), /e-mail/);
});

test("cadastro de cliente com dados novos é aceito", async () => {
  const criado = await new ClienteAuthService(clientes()).cadastrar(cadastro);
  assert.equal(criado.telefone, "62982332727");
});

function avaliacoes({ denunciaAberta }) {
  return new AvaliacaoService({
    avaliacoes: { async buscarDoUsuarioNaLoja() { return null; }, async criar(d) { return { id: 1, ...d }; } },
    lojas: { async buscarDisponivel() { return { id: 3 }; } },
    agendamentos: { async buscarPrimeiro() { return { id: 7 }; } },
    denuncias: { async buscarPrimeiro(where) { return denunciaAberta && where.tipo === "loja" ? { id: 1 } : null; } },
    imagemModerada: async (v) => v,
  });
}
const novaAvaliacao = { lojaId: 3, nota: 2, comentario: "Atendimento demorado" };

test("cliente com denúncia da loja em andamento não avalia a loja", async () => {
  await assert.rejects(avaliacoes({ denunciaAberta: true }).criar(5, novaAvaliacao), (err) => err.status === 409 && /denúncia/.test(err.message));
});

test("sem denúncia em andamento, a avaliação continua normal", async () => {
  const criada = await avaliacoes({ denunciaAberta: false }).criar(5, novaAvaliacao);
  assert.equal(criada.agendamentoId, 7);
});

function denuncias({ temAgendamento }) {
  return new DenunciaService({
    denuncias: { transacao: (fn) => fn({}), async criar(d) { return { id: 1, ...d }; } },
    lojas: { async buscarPorId() { return { id: 3, nome: "Loja" }; } },
    avaliacoes: { async buscarPorId() { return { id: 4, lojaId: 3 }; } },
    agendamentos: { async buscarPrimeiro(where) { return temAgendamento && where.lojaId === 3 ? { id: 7 } : null; } },
    notificacoes: { async notificarLoja() {} },
    usuarios: { async buscarPorId() { return { nome: "Ana" }; } },
  });
}

test("denunciar avaliação exige um agendamento do cliente na loja", async () => {
  const corpo = { tipo: "avaliacao", avaliacaoId: 4, motivo: "Conteúdo ofensivo" };
  await assert.rejects(denuncias({ temAgendamento: true }).criar(5, corpo), (err) => err.status === 400);
  await assert.rejects(denuncias({ temAgendamento: false }).criar(5, { ...corpo, agendamentoId: 7 }), (err) => err.status === 403);
  const criada = await denuncias({ temAgendamento: true }).criar(5, { ...corpo, agendamentoId: 7 });
  assert.equal(criada.agendamentoId, 7);
});

function avisos() {
  const emails = [], sininho = [];
  const servico = new AvisosAdmin({
    notificacoes: { async enfileirarEmail(e) { emails.push(e); }, async notificarLoja(n) { sininho.push(n); } },
    usuarios: { async buscarPorId() { return { id: 5, nome: "Ana", email: "ana@example.test" }; } },
    donos: { async buscarPorId() { return { id: 2, nome: "Carlos", email: "carlos@example.test" }; } },
    lojas: {
      async buscarPorId() { return { id: 3, nome: "Shine", dono: { nome: "Carlos", email: "carlos@example.test" } }; },
      async listar() { return [{ id: 3 }, { id: 4 }]; },
    },
  });
  return { servico, emails, sininho };
}

test("ação do admin no cliente: e-mail para o cliente, sem sininho", async () => {
  const { servico, emails, sininho } = avisos();
  await servico.avisar("usuario", 5, { titulo: "Sua conta foi bloqueada", mensagem: "Bloqueada." });
  assert.equal(emails.length, 1);
  assert.equal(emails[0].destinatarioEmail, "ana@example.test");
  assert.equal(emails[0].destinatarioTipo, "CLIENTE");
  assert.equal(sininho.length, 0);
});

test("ação do admin no parceiro: e-mail e sininho em todas as lojas dele", async () => {
  const { servico, emails, sininho } = avisos();
  await servico.avisar("dono", 2, { titulo: "Sua conta foi suspensa", mensagem: "Suspensa." });
  assert.equal(emails[0].destinatarioTipo, "ESTABELECIMENTO");
  assert.deepEqual(sininho.map((n) => n.lojaId), [3, 4]);
});

test("ação do admin na loja: e-mail ao dono e sininho só naquela loja", async () => {
  const { servico, emails, sininho } = avisos();
  await servico.avisar("loja", 3, { titulo: "Sua loja foi bloqueada", mensagem: "Bloqueada." });
  assert.equal(emails[0].destinatarioEmail, "carlos@example.test");
  assert.deepEqual(sininho.map((n) => n.lojaId), [3]);
});

test("falha no aviso não derruba a ação do admin", async () => {
  const servico = new AvisosAdmin({ notificacoes: { async enfileirarEmail() { throw new Error("fora do ar"); } }, usuarios: { async buscarPorId() { return { email: "a@b.c" }; } } });
  await servico.avisar("usuario", 1, { titulo: "x", mensagem: "y" });
});

test("e-mail da ação do admin usa o título e a mensagem do aviso", () => {
  const { assunto, texto } = montarEmailNotificacao({ tipo: "ALTERACAO_ADMIN", destinatarioTipo: "CLIENTE", payload: { acaoAdmin: true, destinatarioNome: "Ana", titulo: "Sua conta foi bloqueada", mensagem: "Fale com o suporte." } }, { link: "https://x" });
  assert.equal(assunto, "Sua conta foi bloqueada");
  assert.match(texto, /Olá, Ana!/);
  assert.match(texto, /Fale com o suporte\./);
});

function lojaComCnpj(consultarCnpj) {
  return new LojaService({ lojas: { async buscarPrimeiro() { return null; } }, consultarCnpj });
}

test("CNPJ da loja que não existe na Receita é recusado", async () => {
  await assert.rejects(lojaComCnpj(async () => ({ valido: false, origem: "brasilapi" })).cnpjDaLoja(1, "11.222.333/0001-81"), /Receita/);
});

test("CNPJ da loja: consulta à Receita fora do ar não trava o cadastro", async () => {
  const cnpj = await lojaComCnpj(async () => { throw new Error("timeout"); }).cnpjDaLoja(1, "11.222.333/0001-81");
  assert.equal(cnpj, "11222333000181");
});

test("cliente que voltou à loja avalia o novo atendimento (uma avaliação por agendamento)", async () => {
  const pedidos = [];
  const servico = new AvaliacaoService({
    avaliacoes: { async criar(d) { return { id: 2, ...d }; } },
    lojas: { async buscarDisponivel() { return { id: 3 }; } },
    agendamentos: { async buscarPrimeiro(where) { pedidos.push(where); return where.avaliacao === null ? { id: 8 } : { id: 7 }; } },
    imagemModerada: async (v) => v,
  });
  const criada = await servico.criar(5, { ...novaAvaliacao, agendamentoId: 8 });
  assert.equal(criada.agendamentoId, 8);
  assert.equal(pedidos[0].id, 8, "avalia exatamente o atendimento escolhido");
});

test("atendimento já avaliado não recebe segunda avaliação", async () => {
  const servico = new AvaliacaoService({
    avaliacoes: { async criar() { throw new Error("não deveria criar"); } },
    lojas: { async buscarDisponivel() { return { id: 3 }; } },
    agendamentos: { async buscarPrimeiro(where) { return where.avaliacao === null ? null : { id: 7 }; } },
    imagemModerada: async (v) => v,
  });
  await assert.rejects(servico.criar(5, { ...novaAvaliacao, agendamentoId: 7 }), (err) => err.status === 409);
});
