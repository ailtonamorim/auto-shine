const BaseRepository = require("../core/BaseRepository");

/** Acesso aos serviços oferecidos por cada loja (tabela ServicoLoja). */
class ServicoLojaRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "servicoLoja");
  }

  buscarDaLoja(id, lojaId, db) {
    return this.buscarPrimeiro({ id, lojaId }, {}, db);
  }

  contarDaLoja(lojaId) {
    return this.contar({ lojaId });
  }
}

module.exports = ServicoLojaRepository;
