const UsuarioRepository = require("./UsuarioRepository");
const DonoRepository = require("./DonoRepository");
const LojaRepository = require("./LojaRepository");
const ServicoLojaRepository = require("./ServicoLojaRepository");
const AgendamentoRepository = require("./AgendamentoRepository");
const AvaliacaoRepository = require("./AvaliacaoRepository");
const DenunciaRepository = require("./DenunciaRepository");
const FavoritoRepository = require("./FavoritoRepository");
const NotificacaoRepository = require("./NotificacaoRepository");
const EnderecoRepository = require("./EnderecoRepository");

/** Cria todos os repositórios sobre o mesmo cliente Prisma. */
function criarRepositorios(prisma) {
  return {
    usuarios: new UsuarioRepository(prisma),
    donos: new DonoRepository(prisma),
    lojas: new LojaRepository(prisma),
    servicos: new ServicoLojaRepository(prisma),
    agendamentos: new AgendamentoRepository(prisma),
    avaliacoes: new AvaliacaoRepository(prisma),
    denuncias: new DenunciaRepository(prisma),
    favoritos: new FavoritoRepository(prisma),
    notificacoes: new NotificacaoRepository(prisma),
    enderecos: new EnderecoRepository(prisma),
  };
}

module.exports = {
  criarRepositorios,
  UsuarioRepository,
  DonoRepository,
  LojaRepository,
  ServicoLojaRepository,
  AgendamentoRepository,
  AvaliacaoRepository,
  DenunciaRepository,
  FavoritoRepository,
  NotificacaoRepository,
  EnderecoRepository,
};
