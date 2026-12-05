const BaseRepository = require("../core/BaseRepository");

/** Campos do parceiro exibidos no próprio painel (inclui `senha` só para saber se ela existe). */
const perfilSelect = {
  id: true, nome: true, login: true, email: true, cnpj: true, googleId: true, senha: true, createdAt: true,
  _count: { select: { lojas: true } },
};

/** Acesso aos dados de parceiros (tabela Dono). */
class DonoRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "dono");
  }

  buscarPorLogin(login) {
    return this.buscarUnico({ login });
  }

  buscarPorEmail(email) {
    return this.buscarUnico({ email });
  }

  buscarPorCnpj(cnpj) {
    return this.buscarPrimeiro({ cnpj });
  }

  buscarPerfil(id) {
    return this.buscarPorId(id, { select: perfilSelect });
  }

  atualizarPerfil(id, data) {
    return this.atualizar(id, data, { select: { ...perfilSelect, authVersion: true } });
  }
}

module.exports = DonoRepository;
