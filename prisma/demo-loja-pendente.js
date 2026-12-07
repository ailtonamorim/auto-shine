// Loja de demonstração que aguarda aprovação do admin (fila de pendências do painel).
//
// - O seed só a cria quando ela não existe: depois que o admin aprova, ela continua aprovada.
// - `npm run demo:pendente` volta a loja para "pendente", para repetir a aprovação em cada ensaio.
const bcrypt = require("bcrypt");

const LOGIN = "lava-rapido-novo";
const NOME_LOJA = "Lava Rápido Novo Horizonte";

const LOJA = {
  nome: NOME_LOJA,
  descricao: "Lava-rápido recém-cadastrado na plataforma, aguardando aprovação da administração.",
  endereco: "Av. T-9, 2000 - Jardim América, Goiânia",
  latitude: -16.7065,
  longitude: -49.2795,
  precoMedio: 60,
  categoria: "lavagem",
  fotoUrl: "https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=800&q=80",
  capaUrl: "https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=1200&q=80",
  formasPagamento: "Pix, Dinheiro, Cartão de débito",
  agendaDias: "1,2,3,4,5,6",
  agendaHorarios: "08:00,09:00,10:00,11:00,13:00,14:00,15:00,16:00",
  agendaFechamento: "18:00",
  capacidadeSimultanea: 1,
  bloqueado: false,
};

const SERVICOS = [
  { nome: "Lavagem simples", descricao: "Lavagem externa com secagem.", preco: 45, duracao: "40 min" },
  { nome: "Lavagem completa", descricao: "Externa, interna e aspiração.", preco: 75, duracao: "1h" },
];

async function garantirLojaPendente(prisma, { voltarParaPendente = false } = {}) {
  let dono = await prisma.dono.findUnique({ where: { login: LOGIN } });
  if (!dono) {
    dono = await prisma.dono.create({
      data: {
        nome: "Lava Rápido Novo Horizonte LTDA",
        login: LOGIN,
        cnpj: "11444777000161",
        senha: await bcrypt.hash("autoshine123", 10),
        email: `${LOGIN}@autoshine.local`,
        emailVerificadoEm: new Date(),
      },
    });
  }

  let loja = await prisma.loja.findFirst({ where: { donoId: dono.id, nome: NOME_LOJA } });
  if (!loja) {
    loja = await prisma.loja.create({ data: { ...LOJA, donoId: dono.id, statusAprovacao: "pendente" } });
    for (const servico of SERVICOS) await prisma.servicoLoja.create({ data: { ...servico, lojaId: loja.id } });
    return { loja, criada: true };
  }
  if (voltarParaPendente && loja.statusAprovacao !== "pendente") {
    loja = await prisma.loja.update({ where: { id: loja.id }, data: { statusAprovacao: "pendente", bloqueado: false, capacidadeSimultanea: LOJA.capacidadeSimultanea } });
  }
  return { loja, criada: false };
}

module.exports = { garantirLojaPendente, LOGIN, NOME_LOJA };

// Uso direto: node prisma/demo-loja-pendente.js  (volta a loja para "pendente")
if (require.main === module) {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  garantirLojaPendente(prisma, { voltarParaPendente: true })
    .then(({ loja, criada }) => console.log(`${criada ? "Criada" : "Pronta"}: "${loja.nome}" (#${loja.id}) está ${loja.statusAprovacao}. Parceiro: ${LOGIN} / autoshine123`))
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
