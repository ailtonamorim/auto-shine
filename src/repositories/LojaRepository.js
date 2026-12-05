const BaseRepository = require("../core/BaseRepository");
const { filtroLojaDisponivel } = require("../utils/loja");

const resumoAvaliacoes = { avaliacoes: { where: { bloqueado: false }, select: { nota: true } } };

/** Acesso aos dados de lojas (tabela Loja). */
class LojaRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "loja");
  }

  /** Lojas visíveis ao público: aprovadas, ativas e de parceiro não bloqueado. */
  listarDisponiveis() {
    return this.listar({
      where: filtroLojaDisponivel(),
      include: { servicos: true, ...resumoAvaliacoes },
      orderBy: { createdAt: "desc" },
    });
  }

  listarDisponiveisPorIds(ids) {
    return this.listar({ where: { id: { in: ids }, ...filtroLojaDisponivel() }, include: { servicos: true, ...resumoAvaliacoes } });
  }

  listarDoDono(donoId) {
    return this.listar({
      where: { donoId },
      include: {
        servicos: true,
        avaliacoes: { include: { usuario: { select: { nome: true, email: true } } }, orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  buscarDisponivel(id, opcoes = {}, db) {
    return this.buscarPrimeiro({ id, ...filtroLojaDisponivel() }, opcoes, db);
  }

  buscarDisponivelComDetalhes(id) {
    return this.buscarDisponivel(id, {
      include: { servicos: true, avaliacoes: { where: { bloqueado: false }, orderBy: { createdAt: "desc" } } },
    });
  }

  buscarDoDono(id, donoId, db) {
    return this.buscarPrimeiro({ id, donoId }, {}, db);
  }
}

module.exports = LojaRepository;
