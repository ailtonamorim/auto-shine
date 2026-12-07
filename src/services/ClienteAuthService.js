const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const ContaAcesso = require("./ContaAcesso");
const { normalizarEmail, emailValido, cpfTemDigitoValido } = require("../utils/validators");
const { erroSenha } = require("../utils/senha");

/** Cadastro e login dos clientes com e-mail e senha. */
class ClienteAuthService {
  /**
   * @param {object} deps
   * @param {object} deps.usuarios UsuarioRepository
   * @param {object} deps.verificacao módulo utils/verificacao-email
   * @param {Function} deps.gerarToken gera o JWT do cliente
   */
  constructor({ usuarios, donos, verificacao, gerarToken }) {
    this.usuarios = usuarios;
    this.donos = donos;
    this.verificacao = verificacao;
    this.gerarToken = gerarToken;
  }

  /** Cria a conta pendente de confirmação de e-mail. */
  async cadastrar({ nome, email, cpf, telefone, senha } = {}) {
    if (!nome || !email || !cpf || !telefone || !senha) throw new HttpError(400, "Todos os campos são obrigatórios.");
    const emailNorm = normalizarEmail(email);
    if (typeof email !== "string" || !emailValido(emailNorm)) throw new HttpError(400, "Informe um e-mail válido.");
    const cpfNorm = String(cpf).replace(/\D/g, "");
    const telefoneNorm = String(telefone).replace(/\D/g, "");
    if (!cpfTemDigitoValido(cpfNorm)) throw new HttpError(400, "CPF invalido.");
    const erroSenhaNova = erroSenha(senha);
    if (erroSenhaNova) throw new HttpError(400, erroSenhaNova);
    this.verificacao.exigirEnvioEmail();
    const existente = await this.usuarios.buscarPorEmailOuCpf(emailNorm, cpfNorm);
    if (existente) throw new HttpError(409, "Já existe um cadastro com este e-mail ou CPF. Entre ou solicite a confirmação do e-mail.");
    // Um e-mail pertence a um só perfil: não cria cliente com o e-mail de uma empresa.
    if (this.donos && await this.donos.buscarPorEmail(emailNorm)) {
      throw new HttpError(409, "Este e-mail já está cadastrado como conta de empresa. Use outro e-mail para a conta de cliente.");
    }
    const senhaHash = await bcrypt.hash(senha, 10);
    return this.usuarios.criar({ nome: String(nome).trim(), email: emailNorm, cpf: cpfNorm, telefone: telefoneNorm, senha: senhaHash });
  }

  /** Devolve { token, user } ou lança o erro de acesso correspondente. */
  async entrar({ email, senha } = {}) {
    if (!email || !senha) throw new HttpError(400, "Informe email e senha.");
    const usuario = await this.usuarios.buscarPorEmail(normalizarEmail(email));
    if (!usuario) throw new HttpError(401, "Email ou senha inválidos.");
    ContaAcesso.exigirLiberada(usuario);
    ContaAcesso.exigirSenhaLocal(usuario);
    if (!(await bcrypt.compare(senha, usuario.senha))) throw new HttpError(401, "Email ou senha inválidos.");
    const pendencia = this.verificacao.pendenciaEmail(usuario);
    if (pendencia) throw new HttpError(403, pendencia);
    return { token: this.gerarToken(usuario), user: { id: usuario.id, nome: usuario.nome, email: usuario.email } };
  }
}

module.exports = ClienteAuthService;
