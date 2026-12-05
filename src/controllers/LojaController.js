const BaseController = require("../core/BaseController");

/** Lojas e seus serviços (/api/lojas). */
class LojaController extends BaseController {
  constructor(lojaService) {
    super();
    this.service = lojaService;
    const dono = (req) => req.dono.donoId;
    // Erros 400 vindos das validações de preço/duração (utilitários) também voltam ao formulário.
    const erro400 = (err) => (err?.status === 400 && err?.name !== "HttpError" ? [400, { error: err.message }] : undefined);

    this.listar = this.acao(async (_req, res) => {
      res.json({ lojas: await this.service.listarPublicas() });
    }, { erro: "Erro ao buscar lojas.", log: true });

    this.minhas = this.acao(async (req, res) => {
      res.json({ lojas: await this.service.listarDoDono(dono(req)) });
    }, { erro: "Erro ao buscar lojas." });

    this.detalhar = this.acao(async (req, res) => {
      res.json({ loja: await this.service.detalhar(Number(req.params.id)) });
    });

    this.disponibilidade = this.acao(async (req, res) => {
      res.set("Cache-Control", "no-store");
      res.json(await this.service.disponibilidade(Number(req.params.id), {
        servicoId: Number(req.query.servicoId),
        data: req.query.data,
        ignorarAgendamentoId: req.query.ignorarAgendamentoId,
      }));
    }, { statusDoErro: true, erro: "Erro ao buscar disponibilidade." });

    this.criar = this.acao(async (req, res) => {
      res.status(201).json({ loja: await this.service.criar(dono(req), req.body) });
    }, { tratar: erro400, erro: "Erro ao criar loja.", log: "Erro ao criar loja:" });

    this.atualizar = this.acao(async (req, res) => {
      res.json({ loja: await this.service.atualizar(dono(req), Number(req.params.id), req.body) });
    }, { statusDoErro: true, erro: "Erro ao atualizar loja.", log: true });

    this.excluir = this.acao(async (req, res) => {
      await this.service.excluir(dono(req), Number(req.params.id));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir loja." });

    this.criarServico = this.acao(async (req, res) => {
      res.status(201).json({ servico: await this.service.criarServico(dono(req), Number(req.params.lojaId), req.body) });
    }, { tratar: erro400, erro: "Erro ao criar serviço." });

    this.atualizarServico = this.acao(async (req, res) => {
      res.json({ servico: await this.service.atualizarServico(dono(req), Number(req.params.lojaId), Number(req.params.id), req.body) });
    }, { tratar: erro400, erro: "Erro ao atualizar serviço." });

    this.excluirServico = this.acao(async (req, res) => {
      await this.service.excluirServico(dono(req), Number(req.params.lojaId), Number(req.params.id));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir serviço." });
  }
}

module.exports = LojaController;
