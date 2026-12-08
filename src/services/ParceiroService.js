const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const ContaAcesso = require("./ContaAcesso");
const { normalizarLoginDono, normalizarCnpj, normalizarEmail, emailValido, cnpjTemDigitoValido } = require("../utils/validators");
const { erroSenha } = require("../utils/senha");

/** Dados do parceiro que podem ir para o navegador (nunca a senha em si). */
function serializarDono(dono) {
  return {
    id: dono.id,
    nome: dono.nome,
    login: dono.login,
    email: dono.email || null,
    cnpj: dono.cnpj || null,
    createdAt: dono.createdAt,
    hasPassword: Boolean(dono.senha),
    googleLinked: Boolean(dono.googleId),
    totalLojas: dono._count?.lojas || 0,
  };
}

/** Conta do parceiro: cadastro, login, perfil, notificações e denúncias recebidas. */
class ParceiroService {
  /**
   * @param {object} deps
   * @param {object} deps.donos DonoRepository
   * @param {object} deps.notificacoes NotificacaoRepository
   * @param {object} deps.denuncias DenunciaRepository
   * @param {object} deps.verificacao módulo utils/verificacao-email
   * @param {Function} deps.consultarCnpj consulta externa do CNPJ
   * @param {Function} deps.gerarToken gera o JWT do parceiro
   */
  constructor({ donos, usuarios, notificacoes, denuncias, verificacao, consultarCnpj, gerarToken }) {
    this.donos = donos;
    this.usuarios = usuarios;
    this.notificacoes = notificacoes;
    this.denuncias = denuncias;
    this.verificacao = verificacao;
    this.consultarCnpj = consultarCnpj;
    this.gerarToken = gerarToken;
  }

  async cadastrar({ nome, login, cnpj, email, senha } = {}) {
    // O CNPJ é opcional na conta: cada loja informa o seu ao ser cadastrada.
    if (!nome || !login || !email || !senha) throw new HttpError(400, "Preencha todos os campos.");
    const loginNorm = normalizarLoginDono(login);
    const cnpjNorm = normalizarCnpj(cnpj);
    const emailNorm = email ? normalizarEmail(email) : null;
    if (loginNorm.length < 4) throw new HttpError(400, "Login deve ter pelo menos 4 caracteres.");
    if (cnpjNorm && !cnpjTemDigitoValido(cnpjNorm)) throw new HttpError(400, "CNPJ inválido.");
    const erroSenhaNova = erroSenha(senha);
    if (erroSenhaNova) throw new HttpError(400, erroSenhaNova);
    if (typeof email !== "string" || !emailValido(emailNorm)) throw new HttpError(400, "Email inválido.");
    this.verificacao.exigirEnvioEmail();
    if (cnpjNorm) await this.avisarCnpjNaReceita(cnpjNorm);
    if (await this.donos.buscarPorLogin(loginNorm)) throw new HttpError(409, "Este login ja esta em uso.");
    if (cnpjNorm && await this.donos.buscarPorCnpj(cnpjNorm)) throw new HttpError(409, "Este CNPJ ja esta cadastrado no sistema.");
    if (emailNorm && await this.donos.buscarPorEmail(emailNorm)) throw new HttpError(409, "Este e-mail já está em uso por outra empresa.");
    // Um e-mail pertence a um só perfil: não cria empresa com o e-mail de um cliente.
    if (emailNorm && this.usuarios && await this.usuarios.buscarPorEmail(emailNorm)) {
      throw new HttpError(409, "Este e-mail já está cadastrado como conta de cliente. Use o e-mail da empresa.");
    }
    const senhaHash = await bcrypt.hash(senha, 10);
    return this.donos.criar({ nome: String(nome).trim(), login: loginNorm, cnpj: cnpjNorm || null, email: emailNorm, senha: senhaHash });
  }

  /** A consulta à Receita só gera aviso: a BrasilAPI pode estar fora do ar ou desatualizada. */
  async avisarCnpjNaReceita(cnpj) {
    try {
      const resultado = await this.consultarCnpj(cnpj);
      if (!resultado.valido) console.warn(`Aviso: CNPJ ${cnpj} nao encontrado na Receita Federal, mas permitindo cadastro.`);
    } catch (err) {
      console.warn(`Aviso: Erro ao validar CNPJ com BrasilAPI: ${err.message}`);
    }
  }

  async entrar({ login, senha } = {}) {
    if (!login || !senha) throw new HttpError(400, "Informe login e senha.");
    const dono = await this.donos.buscarPorLogin(String(login).trim().toLowerCase());
    if (!dono) throw new HttpError(401, "Login ou senha inválidos.");
    ContaAcesso.exigirLiberada(dono, { parceiro: true });
    ContaAcesso.exigirSenhaLocal(dono);
    if (!(await bcrypt.compare(senha, dono.senha))) throw new HttpError(401, "Login ou senha inválidos.");
    const pendencia = this.verificacao.pendenciaEmail(dono);
    if (pendencia) throw new HttpError(403, pendencia);
    return { token: this.gerarToken(dono), dono: { id: dono.id, nome: dono.nome, login: dono.login } };
  }

  async perfil(donoId) {
    const dono = await this.donos.buscarPerfil(donoId);
    if (!dono) throw new HttpError(404, "Dono nao encontrado.");
    return serializarDono(dono);
  }

  /**
   * Atualiza nome e CNPJ. Troca de e-mail exige confirmar o novo endereço; até existir esse
   * fluxo para o próprio parceiro, o e-mail só muda pelo admin, que revoga sessões e pede nova confirmação.
   */
  async atualizarPerfil(donoId, corpo = {}) {
    const atual = await this.donos.buscarPorId(donoId);
    if (!atual) throw new HttpError(404, "Dono nao encontrado.");

    const nome = String(corpo?.nome || atual.nome).trim();
    const emailInformado = corpo?.email !== undefined ? normalizarEmail(corpo.email) : atual.email;
    if (emailInformado !== atual.email) {
      throw new HttpError(400, "Para trocar o e-mail da conta, fale com o suporte. Ele precisa ser confirmado novamente.");
    }
    const email = atual.email;
    const cnpj = corpo?.cnpj !== undefined ? normalizarCnpj(corpo.cnpj) : atual.cnpj;

    if (nome.length < 2) throw new HttpError(400, "Informe um nome valido.");
    if (email && !emailValido(email)) throw new HttpError(400, "Email invalido.");
    if (cnpj && !cnpjTemDigitoValido(cnpj)) throw new HttpError(400, "CNPJ invalido.");
    if (cnpj && cnpj !== atual.cnpj) {
      const cnpjExistente = await this.donos.buscarPorCnpj(cnpj);
      if (cnpjExistente && cnpjExistente.id !== atual.id) throw new HttpError(409, "Este CNPJ ja esta em uso.");
    }

    const dono = await this.donos.atualizarPerfil(atual.id, { nome, cnpj: cnpj || null });
    // O token precisa da versão atual do login; sem ela, a sessão seria encerrada.
    return { dono: serializarDono(dono), token: this.gerarToken(dono) };
  }

  async notificacoesDoDono(donoId) {
    const [notificacoes, naoLidas] = await this.notificacoes.listarDoDono(donoId);
    return { notificacoes, naoLidas };
  }

  async marcarNotificacaoLida(donoId, id) {
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "ID de notificação inválido.");
    const atualizada = await this.notificacoes.marcarLidaDoDono(id, donoId);
    if (!atualizada.count) throw new HttpError(404, "Notificação não encontrada.");
  }

  denunciasRecebidas(donoId) {
    return this.denuncias.listarDoDono(donoId);
  }
}

module.exports = ParceiroService;
