const BaseController = require("../core/BaseController");

/** Validações de documentos, geocodificação e upload de imagens. */
class ValidacaoController extends BaseController {
  constructor({ validacaoService, imagemService }) {
    super();
    this.validacoes = validacaoService;
    this.imagens = imagemService;

    this.cpf = this.acao(async (req, res) => {
      res.json(await this.validacoes.validarCpf(req.params.cpf));
    });

    this.cep = this.acao(async (req, res) => {
      res.json(await this.validacoes.validarCep(req.params.cep));
    });

    this.cnpj = this.acao(async (req, res) => {
      res.json(await this.validacoes.validarCnpj(req.params.cnpj));
    });

    this.geocode = this.acao(async (req, res) => {
      res.json(await this.validacoes.buscarEndereco(req.query.endereco));
    }, { status: 503, erro: "Não foi possível consultar o serviço de geocoding agora." });

    this.geocodeReverso = this.acao(async (req, res) => {
      res.json(await this.validacoes.buscarEnderecoPorCoordenadas(Number(req.query.lat), Number(req.query.lon)));
    }, { status: 503, erro: "Não foi possível consultar o endereço agora." });

    // Erros de imagem trazem status e o resultado da moderação para o usuário entender o bloqueio.
    const erroImagem = (padrao) => (err) => [err.status || 500, { error: err.message || padrao, moderacao: err.moderacao }];

    this.moderarImagem = this.acao(async (req, res) => {
      const moderacao = await this.imagens.moderarImagem(req.body || {});
      res.status(moderacao.bloqueada ? 422 : 200).json(moderacao);
    }, { tratar: erroImagem("Erro ao moderar imagem.") });

    this.enviarImagem = this.acao(async (req, res) => {
      const { url, moderacao } = await this.imagens.salvarImagem(req.body || {});
      res.status(201).json({ url, moderacao });
    }, { tratar: erroImagem("Erro ao salvar imagem.") });
  }
}

module.exports = ValidacaoController;
