const HttpError = require("../core/HttpError");
const { normalizarCpf, normalizarCnpj, cpfTemDigitoValido, cnpjTemDigitoValido, coordenadasValidas } = require("../utils/validators");

/**
 * Validações de documentos e geocodificação usadas nos formulários.
 * As consultas externas (SERPRO, BrasilAPI, Nominatim) chegam por injeção,
 * então podem ser trocadas sem mudar esta classe.
 */
class ValidacaoService {
  constructor({ consultarCpf, consultarCnpj, geocodificar, geocodificarReverso, consultarCep }) {
    this.consultarCep = consultarCep;
    this.consultarCpf = consultarCpf;
    this.consultarCnpj = consultarCnpj;
    this.geocodificar = geocodificar;
    this.geocodificarReverso = geocodificarReverso;
  }

  /** CPF: dígitos locais e, se configurada, consulta oficial. */
  async validarCpf(valor) {
    const cpf = normalizarCpf(valor);
    if (cpf.length !== 11 || !cpfTemDigitoValido(cpf)) throw new HttpError(400, { valido: false, origem: "local", mensagem: "CPF invalido." });
    try {
      const oficial = await this.consultarCpf(cpf);
      if (oficial) return oficial;
    } catch (err) {
      console.warn(`Aviso: não foi possível validar CPF no SERPRO: ${err.message}`);
    }
    return { valido: true, origem: "local", mensagem: "CPF com dígitos válidos. Configure a API oficial SERPRO para consulta cadastral." };
  }

  async validarCnpj(valor) {
    const cnpj = normalizarCnpj(valor);
    if (!cnpjTemDigitoValido(cnpj)) throw new HttpError(400, { valido: false, origem: "local", mensagem: "CNPJ inválido." });
    try {
      return await this.consultarCnpj(cnpj);
    } catch (err) {
      console.warn(`Aviso: não foi possível validar CNPJ na BrasilAPI: ${err.message}`);
    }
    return { valido: true, origem: "local", mensagem: "CNPJ com dígitos válidos. Consulta oficial indisponível agora." };
  }

  /** CEP: 8 dígitos e endereço oficial (rua, bairro, cidade e UF). */
  async validarCep(valor) {
    const cep = String(valor || "").replace(/\D/g, "");
    if (cep.length !== 8) throw new HttpError(400, "O CEP deve ter 8 números.");
    let endereco;
    try {
      endereco = await this.consultarCep(cep);
    } catch (err) {
      console.warn(`Aviso: não foi possível consultar o CEP: ${err.message}`);
      throw new HttpError(503, "Não foi possível consultar o CEP agora. Tente novamente.");
    }
    if (!endereco) throw new HttpError(404, "CEP não encontrado.");
    return { valido: true, endereco };
  }

  async buscarEndereco(texto) {
    const endereco = String(texto || "").trim();
    if (endereco.length < 6) throw new HttpError(400, "Informe um endereço mais completo.");
    const resultados = await this.geocodificar(endereco);
    if (!resultados.length) throw new HttpError(404, "Endereço não encontrado.");
    return { resultados, melhor: resultados[0], origem: "nominatim" };
  }

  async buscarEnderecoPorCoordenadas(latitude, longitude) {
    if (!coordenadasValidas(latitude, longitude)) throw new HttpError(400, "Coordenadas invalidas.");
    return { resultado: await this.geocodificarReverso(latitude, longitude), origem: "nominatim" };
  }
}

module.exports = ValidacaoService;
