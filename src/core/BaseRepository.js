/**
 * Base dos repositórios: única camada que conversa com o Prisma.
 *
 * Os métodos recebem `db` opcional para participar de uma transação
 * (`prisma.$transaction(async (tx) => repo.metodo(..., tx))`).
 */
class BaseRepository {
  /**
   * @param {object} prisma cliente Prisma (ou o mock usado nos testes)
   * @param {string} modelo nome do delegate (ex.: "usuario", "loja")
   */
  constructor(prisma, modelo) {
    this.prisma = prisma;
    this.modelo = modelo;
  }

  /** Delegate do modelo no cliente informado (padrão: o cliente principal). */
  tabela(db = this.prisma) {
    return db[this.modelo];
  }

  transacao(fn) {
    return this.prisma.$transaction(fn);
  }

  buscarPorId(id, opcoes = {}, db) {
    return this.tabela(db).findUnique({ where: { id }, ...opcoes });
  }

  buscarUnico(where, opcoes = {}, db) {
    return this.tabela(db).findUnique({ where, ...opcoes });
  }

  buscarPrimeiro(where, opcoes = {}, db) {
    return this.tabela(db).findFirst({ where, ...opcoes });
  }

  listar(args = {}, db) {
    return this.tabela(db).findMany(args);
  }

  contar(where, db) {
    return this.tabela(db).count({ where });
  }

  criar(data, opcoes = {}, db) {
    return this.tabela(db).create({ data, ...opcoes });
  }

  atualizar(id, data, opcoes = {}, db) {
    return this.tabela(db).update({ where: { id }, data, ...opcoes });
  }

  atualizarVarios(where, data, db) {
    return this.tabela(db).updateMany({ where, data });
  }

  remover(id, db) {
    return this.tabela(db).delete({ where: { id } });
  }

  removerVarios(where, db) {
    return this.tabela(db).deleteMany({ where });
  }
}

module.exports = BaseRepository;
