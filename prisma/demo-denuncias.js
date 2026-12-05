// Denúncias de demonstração para o painel do admin e a defesa do parceiro.
//
// 1. Shine Expert Centro, sem defesa: o parceiro (shine-centro) envia a defesa ao vivo.
// 2. Eco Brilho, já contestada: o admin lê a defesa e dá o parecer.
// 3. Avaliação da FastWash denunciada: moderação de avaliações.
//
// - O seed só cria as que não existem (não desfaz o que foi feito na demo).
// - `npm run demo:denuncias` volta as três ao estado inicial para um novo ensaio.
const DEMO = [
  {
    chave: "Cobraram R$ 20 a mais do que o preço da lavagem completa anunciado no site.",
    tipo: "loja",
    loja: "Shine Expert Centro",
    motivo: "Preço diferente do anunciado",
    inicial: { status: "pendente", respostaLoja: null, anexosResposta: null, dataResposta: null, parecerAdmin: null },
    notificar: true,
  },
  {
    chave: "O atendente foi grosseiro quando perguntei sobre o prazo de entrega do carro.",
    tipo: "loja",
    loja: "Eco Brilho Água Consciente",
    motivo: "Atendimento inadequado",
    inicial: {
      status: "contestada",
      respostaLoja: "Conversamos com a equipe e revisamos o atendimento. O prazo informado ao cliente estava correto e oferecemos um desconto na próxima lavagem como pedido de desculpas.",
      anexosResposta: "[]",
      dataResposta: new Date(),
      parecerAdmin: null,
    },
  },
  {
    chave: "Essa avaliação parece ter sido escrita por alguém da própria loja.",
    tipo: "avaliacao",
    loja: "FastWash Marista",
    avaliacao: "Ótimo para lavar antes de reunião.",
    motivo: "Avaliação suspeita de ser falsa",
    inicial: { status: "aberta", respostaLoja: null, anexosResposta: null, dataResposta: null, parecerAdmin: null },
  },
];

async function garantirDenunciasDemo(prisma, { voltarAoInicio = false } = {}) {
  const cliente = await prisma.usuario.findUnique({ where: { email: "cliente@autoshine.local" }, select: { id: true } });
  const resultado = [];
  for (const item of DEMO) {
    const loja = await prisma.loja.findFirst({ where: { nome: item.loja }, select: { id: true } });
    if (!loja) continue;
    let avaliacaoId = null;
    if (item.tipo === "avaliacao") {
      const avaliacao = await prisma.avaliacao.findFirst({ where: { lojaId: loja.id, comentario: item.avaliacao }, select: { id: true } });
      if (!avaliacao) continue;
      avaliacaoId = avaliacao.id;
    }

    const existente = await prisma.denuncia.findFirst({ where: { detalhes: item.chave }, select: { id: true } });
    if (existente && !voltarAoInicio) { resultado.push({ id: existente.id, loja: item.loja, acao: "mantida" }); continue; }

    const dados = {
      tipo: item.tipo, motivo: item.motivo, detalhes: item.chave, lojaId: loja.id, avaliacaoId,
      usuarioId: cliente?.id || null, ...item.inicial,
    };
    const denuncia = existente
      ? await prisma.denuncia.update({ where: { id: existente.id }, data: dados })
      : await prisma.denuncia.create({ data: dados });
    // Uma denúncia "procedente" bloqueia a loja; o reinício desfaz isso para o próximo ensaio.
    if (voltarAoInicio) await prisma.loja.update({ where: { id: loja.id }, data: { bloqueado: false } });
    if (avaliacaoId && voltarAoInicio) await prisma.avaliacao.update({ where: { id: avaliacaoId }, data: { bloqueado: false } });
    if (item.notificar && !existente) {
      await prisma.notificacao.create({ data: {
        lojaId: loja.id, titulo: "Nova denúncia recebida", tipo: "DENUNCIA_RECEBIDA",
        mensagem: `Sua loja recebeu uma denúncia pelo motivo: ${item.motivo}. A equipe fará a análise.`,
      } });
    }
    resultado.push({ id: denuncia.id, loja: item.loja, acao: existente ? "reiniciada" : "criada" });
  }
  return resultado;
}

module.exports = { garantirDenunciasDemo };

// Uso direto: node prisma/demo-denuncias.js  (volta as denúncias ao estado inicial)
if (require.main === module) {
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  garantirDenunciasDemo(prisma, { voltarAoInicio: true })
    .then((lista) => lista.forEach((d) => console.log(`Denúncia #${d.id} (${d.loja}): ${d.acao}`)))
    .catch((err) => { console.error(err); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
