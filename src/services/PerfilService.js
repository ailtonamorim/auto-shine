const bcrypt = require("bcrypt");
const HttpError = require("../core/HttpError");
const { normalizarEmail, normalizarTelefone } = require("../utils/validators");
const { erroSenha, dadosTrocaSenha } = require("../utils/senha");

const CAMPOS_ENDERECO = ["nome", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "referencia", "principal"];

function nomeValido(nome) {
  const valor = String(nome || "").trim();
  return valor.length >= 2 && valor.length <= 80;
}

function telefoneValido(telefone) {
  const valor = normalizarTelefone(telefone);
  return valor.length >= 10 && valor.length <= 11;
}

/** Normaliza e valida o endereço enviado pelo formulário (erros viram 400 com a mensagem). */
function validarEndereco(endereco) {
  const dados = {
    nome: String(endereco?.nome || "").trim(),
    cep: String(endereco?.cep || "").replace(/\D/g, ""),
    logradouro: String(endereco?.logradouro || "").trim(),
    numero: String(endereco?.numero || "").trim(),
    bairro: String(endereco?.bairro || "").trim(),
    cidade: String(endereco?.cidade || "").trim(),
    uf: String(endereco?.uf || "").trim().toUpperCase(),
    referencia: String(endereco?.referencia || "").trim(),
    complemento: String(endereco?.complemento || "").trim(),
    principal: Boolean(endereco?.principal),
  };
  if (!dados.nome || !dados.logradouro || !dados.numero || !dados.bairro || !dados.cidade || !dados.uf) {
    throw new HttpError(400, "Preencha todos os campos obrigatórios do endereço.");
  }
  if (dados.cep && dados.cep.length !== 8) throw new HttpError(400, "CEP inválido.");
  if (!/^[A-Z]{2}$/.test(dados.uf)) throw new HttpError(400, "UF inválida.");
  return dados;
}

/** Só os campos do endereço que vão para o banco e para a tela. */
function camposEndereco(endereco) {
  return Object.fromEntries(CAMPOS_ENDERECO.map((campo) => [campo, endereco[campo]]));
}

/** Dados do cliente que podem ir para o navegador. */
function serializarUsuario(usuario) {
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    telefone: usuario.telefone || "",
    fotoPerfilUrl: usuario.fotoPerfilUrl || "",
    createdAt: usuario.createdAt,
    hasPassword: Boolean(usuario.senha),
  };
}

/** Perfil do cliente: dados pessoais, foto, senha e endereços. */
class PerfilService {
  constructor({ usuarios, enderecos, salvarImagem }) {
    this.usuarios = usuarios;
    this.enderecos = enderecos;
    this.salvarImagem = salvarImagem;
  }

  async carregar(usuarioId) {
    const usuario = await this.usuarios.buscarComEnderecos(usuarioId);
    if (!usuario) throw new HttpError(404, "Usuário não encontrado.");
    return {
      user: serializarUsuario(usuario),
      addresses: usuario.enderecos.map((endereco) => ({ id: endereco.id, ...camposEndereco(endereco) })),
    };
  }

  async trocarFoto(usuarioId, { imagem, nomeArquivo } = {}) {
    if (!imagem) throw new HttpError(400, "Selecione uma imagem para continuar.");
    const { url } = await this.salvarImagem({ imagem, nomeArquivo: nomeArquivo || "perfil", escopo: "perfil" });
    return serializarUsuario(await this.usuarios.atualizar(usuarioId, { fotoPerfilUrl: url }));
  }

  async removerFoto(usuarioId) {
    return serializarUsuario(await this.usuarios.atualizar(usuarioId, { fotoPerfilUrl: null }));
  }

  async atualizarDados(usuario, { nome, telefone } = {}) {
    if (!nomeValido(nome)) throw new HttpError(400, "Informe um nome válido com pelo menos 2 caracteres.");
    if (!telefoneValido(telefone)) throw new HttpError(400, "Telefone inválido. Use DDD + número com 10 ou 11 dígitos.");
    if (this.usuarios.buscarOutroCom && await this.usuarios.buscarOutroCom("telefone", normalizarTelefone(telefone), usuario.id)) {
      throw new HttpError(409, "Este telefone já está cadastrado em outra conta.");
    }
    const atualizado = await this.usuarios.atualizar(Number(usuario.id), {
      nome: String(nome).trim(),
      telefone: normalizarTelefone(telefone),
    });
    return {
      id: atualizado.id,
      nome: atualizado.nome,
      email: normalizarEmail(usuario.email),
      telefone: atualizado.telefone || "",
      fotoPerfilUrl: atualizado.fotoPerfilUrl || "",
    };
  }

  /** Troca a senha e invalida as sessões abertas (authVersion). */
  async trocarSenha(sessao, { senhaAtual, novaSenha, confirmarSenha } = {}) {
    if (!senhaAtual || !novaSenha || !confirmarSenha) throw new HttpError(400, "Preencha a senha atual, a nova senha e a confirmação.");
    if (novaSenha !== confirmarSenha) throw new HttpError(400, "A confirmação da nova senha não confere.");
    const erroSenhaNova = erroSenha(novaSenha);
    if (erroSenhaNova) throw new HttpError(400, erroSenhaNova);

    const usuario = await this.usuarios.buscarPorId(Number(sessao.id));
    if (!usuario) throw new HttpError(404, "Usuário não encontrado.");
    if (!usuario.senha) throw new HttpError(400, "Esta conta usa login social e não possui senha cadastrada.");
    if (!(await bcrypt.compare(String(senhaAtual), usuario.senha))) throw new HttpError(401, "A senha atual informada está incorreta.");

    const novaSenhaHash = await bcrypt.hash(String(novaSenha), 10);
    const result = await this.usuarios.atualizarVarios(
      { id: usuario.id, senha: usuario.senha, authVersion: sessao.authVersion ?? 0 },
      dadosTrocaSenha(novaSenhaHash),
    );
    if (result.count !== 1) throw new HttpError(409, "A conta foi atualizada durante a operação. Faça login novamente.");
  }

  async adicionarEndereco(usuarioId, corpo) {
    const dados = validarEndereco(corpo);
    if (dados.principal) await this.enderecos.desmarcarPrincipal(usuarioId);
    return this.enderecos.criar({ usuarioId, ...camposEndereco(dados) });
  }

  async atualizarEndereco(usuarioId, enderecoId, corpo) {
    const dados = validarEndereco(corpo);
    await this.exigirDono(usuarioId, enderecoId, "Você não tem permissão para alterar este endereço.");
    if (dados.principal) await this.enderecos.desmarcarPrincipal(usuarioId, enderecoId);
    return this.enderecos.atualizar(enderecoId, camposEndereco(dados));
  }

  async removerEndereco(usuarioId, enderecoId) {
    await this.exigirDono(usuarioId, enderecoId, "Você não tem permissão para remover este endereço.");
    await this.enderecos.remover(enderecoId);
  }

  async exigirDono(usuarioId, enderecoId, mensagem) {
    const endereco = await this.enderecos.buscarPorId(enderecoId);
    if (!endereco || endereco.usuarioId !== usuarioId) throw new HttpError(403, mensagem);
  }
}

module.exports = PerfilService;
