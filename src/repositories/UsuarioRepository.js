const BaseRepository = require("../core/BaseRepository");

/** Acesso aos dados de clientes (tabela Usuario). */
class UsuarioRepository extends BaseRepository {
  constructor(prisma) {
    super(prisma, "usuario");
  }

  buscarPorEmail(email, db) {
    return this.buscarUnico({ email }, {}, db);
  }

  buscarPorEmailOuCpf(email, cpf) {
    return this.buscarPrimeiro({ OR: [{ email }, { cpf }] });
  }

  /** Outro cliente (que não seja `excetoId`) com este campo: e-mail, CPF ou telefone não se repetem. */
  buscarOutroCom(campo, valor, excetoId = null) {
    if (!valor) return null;
    return this.buscarPrimeiro({ [campo]: valor, ...(excetoId ? { NOT: { id: Number(excetoId) } } : {}) });
  }

  /** Apaga o cliente e desvincula reservas, avaliações e denúncias, que ficam como histórico. */
  excluirMantendoHistorico(id) {
    const db = this.prisma;
    return db.$transaction([
      db.agendamento.updateMany({ where: { usuarioId: id }, data: { usuarioId: null } }),
      db.avaliacao.updateMany({ where: { usuarioId: id }, data: { usuarioId: null } }),
      db.denuncia.updateMany({ where: { usuarioId: id }, data: { usuarioId: null } }),
      db.usuario.delete({ where: { id } }),
    ]);
  }

  buscarComEnderecos(id) {
    return this.buscarPorId(id, { include: { enderecos: { orderBy: { principal: "desc" } } } });
  }
}

module.exports = UsuarioRepository;
