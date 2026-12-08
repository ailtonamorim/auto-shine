const bcrypt = require("bcrypt");
const HttpError = require("../../core/HttpError");
const { normalizarLoginDono, normalizarCnpj, normalizarEmail, normalizarCpf, normalizarTelefone, emailValido, cnpjTemDigitoValido, cpfTemDigitoValido } = require("../../utils/validators");
const { erroSenha, dadosTrocaSenha } = require("../../utils/senha");

const DIAS_SUSPENSAO = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

const usuarioSelect = {
  id: true, nome: true, email: true, cpf: true, telefone: true, googleId: true, bloqueado: true, suspensoAte: true, createdAt: true,
  _count: { select: { agendamentos: true, avaliacoes: true, denuncias: true } },
};
const donoSelect = {
  id: true, nome: true, login: true, email: true, emailVerificadoEm: true, cnpj: true, googleId: true, bloqueado: true, suspensoAte: true, createdAt: true,
  _count: { select: { lojas: true } },
};

const idValido = (id) => Number.isInteger(id) && id >= 1;

/** Senha definida pelo admin: valida a política e devolve os campos que invalidam as sessões. */
async function dadosNovaSenha(senha) {
  const novaSenha = String(senha || "");
  if (!novaSenha) return {};
  const erro = erroSenha(novaSenha);
  if (erro) throw new HttpError(400, erro);
  return dadosTrocaSenha(await bcrypt.hash(novaSenha, 10));
}

/** Contas de clientes e parceiros administradas pelo painel. */
class AdminContaService {
  /**
   * @param {object} deps
   * @param {object} deps.usuarios UsuarioRepository
   * @param {object} deps.donos DonoRepository
   * @param {object} deps.lojas LojaRepository
   * @param {Function} deps.excluirLoja remove a loja e os dados ligados a ela
   */
  constructor({ usuarios, donos, lojas, excluirLoja }) {
    this.usuarios = usuarios;
    this.donos = donos;
    this.lojas = lojas;
    this.excluirLoja = excluirLoja;
    this.repositorio = { usuario: usuarios, dono: donos };
  }

  /** Bloqueia ou desbloqueia por tempo indeterminado. */
  async definirBloqueio(tipo, id, bloqueado) {
    if (!idValido(id)) throw new HttpError(400, "ID invalido.");
    return this.repositorio[tipo].atualizar(id, { bloqueado });
  }

  /** Suspende por 30 dias ou reativa. */
  async definirSuspensao(tipo, id, suspender) {
    if (!idValido(id)) throw new HttpError(400, "ID invalido.");
    const conta = await this.repositorio[tipo].atualizar(id, {
      suspensoAte: suspender ? new Date(Date.now() + DIAS_SUSPENSAO * DIA_MS) : null,
    }, { select: { id: true, suspensoAte: true, bloqueado: true } });
    return { conta, diasSuspensao: suspender ? DIAS_SUSPENSAO : 0 };
  }

  // --- Clientes ---

  listarUsuarios() {
    return this.usuarios.listar({ select: usuarioSelect, orderBy: { createdAt: "desc" } });
  }

  async detalharUsuario(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const usuario = await this.usuarios.buscarPorId(id, { select: usuarioSelect });
    if (!usuario) throw new HttpError(404, "Usuario nao encontrado.");
    return usuario;
  }

  /** Troca de e-mail pelo admin exige nova confirmação e encerra as sessões da conta. */
  async atualizarUsuario(id, corpo = {}) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const atual = await this.usuarios.buscarPorId(id);
    if (!atual) throw new HttpError(404, "Usuario nao encontrado.");
    const nome = String(corpo?.nome ?? atual.nome).trim();
    const email = normalizarEmail(corpo?.email ?? atual.email);
    const cpf = corpo?.cpf === undefined ? atual.cpf : normalizarCpf(corpo.cpf);
    const telefone = corpo?.telefone === undefined ? atual.telefone : normalizarTelefone(corpo.telefone);
    const cpfAlterado = cpf !== (atual.cpf || "");
    const telefoneAlterado = telefone !== (atual.telefone || "");
    if (!nome || !email) throw new HttpError(400, "Informe nome e email.");
    if (!emailValido(email)) throw new HttpError(400, "Email invalido.");
    if (cpfAlterado && cpf && !cpfTemDigitoValido(cpf)) throw new HttpError(400, "CPF invalido.");
    if (telefoneAlterado && telefone && telefone.length < 10) throw new HttpError(400, "Telefone invalido.");
    if (email !== atual.email) {
      const existente = await this.usuarios.buscarPorEmail(email);
      if (existente && existente.id !== id) throw new HttpError(409, "Este email ja pertence a outro usuario.");
      // Um e-mail pertence a um só perfil: não pode ser de cliente e de empresa ao mesmo tempo.
      if (this.donos && await this.donos.buscarPorEmail(email)) {
        throw new HttpError(409, "Este e-mail ja esta cadastrado como conta de empresa.");
      }
    }
    if (cpf && cpfAlterado) {
      const existente = await this.usuarios.buscarPrimeiro({ cpf });
      if (existente && existente.id !== id) throw new HttpError(409, "Este CPF ja pertence a outro usuario.");
    }
    const data = { nome, email, cpf: cpf || null, telefone: telefone || null };
    if (email !== atual.email) Object.assign(data, {
      emailVerificadoEm: null, emailVerificacaoToken: null, emailVerificacaoExpiraEm: null,
      emailVerificacaoEnviadaEm: null, resetToken: null, resetTokenExpiry: null,
      googleId: null, authVersion: { increment: 1 },
    });
    Object.assign(data, await dadosNovaSenha(corpo?.senha));
    return this.usuarios.atualizar(id, data, { select: usuarioSelect });
  }

  /** Remove a conta e mantém reservas, avaliações e denúncias sem o vínculo com o cliente. */
  async excluirUsuario(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    await this.usuarios.excluirMantendoHistorico(id);
  }

  // --- Parceiros ---

  listarDonos() {
    return this.donos.listar({ select: donoSelect, orderBy: { createdAt: "desc" } });
  }

  async detalharDono(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const dono = await this.donos.buscarPorId(id, { select: donoSelect });
    if (!dono) throw new HttpError(404, "Parceiro nao encontrado.");
    return dono;
  }

  async atualizarDono(id, corpo = {}) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const atual = await this.donos.buscarPorId(id);
    if (!atual) throw new HttpError(404, "Parceiro nao encontrado.");
    const nome = String(corpo?.nome ?? atual.nome).trim();
    const login = normalizarLoginDono(corpo?.login ?? atual.login);
    const cnpj = corpo?.cnpj === undefined ? atual.cnpj : normalizarCnpj(corpo.cnpj);
    const cnpjAlterado = cnpj !== (atual.cnpj || "");
    if (!nome || !login) throw new HttpError(400, "Informe nome e login do parceiro.");
    if (login.length < 4) throw new HttpError(400, "Login do parceiro deve ter pelo menos 4 caracteres.");
    if (cnpjAlterado && cnpj && !cnpjTemDigitoValido(cnpj)) throw new HttpError(400, "CNPJ invalido.");
    if (login !== atual.login) {
      const existente = await this.donos.buscarPorLogin(login);
      if (existente && existente.id !== id) throw new HttpError(409, "Este login ja pertence a outro parceiro.");
    }
    if (cnpj && cnpjAlterado) {
      const existente = await this.donos.buscarPorCnpj(cnpj);
      if (existente && existente.id !== id) throw new HttpError(409, "Este CNPJ ja pertence a outro parceiro.");
    }
    const data = { nome, login, cnpj: cnpj || null, ...(await dadosNovaSenha(corpo?.senha)) };
    return this.donos.atualizar(id, data, { select: donoSelect });
  }

  /** Exclui o parceiro e todas as lojas dele (com reservas, avaliações e denúncias). */
  async excluirDono(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const lojas = await this.lojas.listar({ where: { donoId: id }, select: { id: true } });
    for (const loja of lojas) await this.excluirLoja(loja.id);
    await this.donos.remover(id);
  }
}

module.exports = AdminContaService;
