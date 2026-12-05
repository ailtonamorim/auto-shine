const path = require("path");
const BaseController = require("../../core/BaseController");
const AdminModeracaoService = require("../../services/admin/AdminModeracaoService");

/** Avaliações e denúncias no painel admin. */
class AdminModeracaoController extends BaseController {
  constructor({ moderacaoService, defesaService }) {
    super();
    const id = (req) => Number(req.params.id);
    const erroDenuncia = { statusDoErro: true, exporMensagem: true, erro: "Erro ao atualizar denúncia." };

    this.listarAvaliacoes = this.acao(async (_req, res) => {
      res.json({ avaliacoes: await moderacaoService.listarAvaliacoes() });
    }, { erro: "Erro ao carregar avaliações." });

    this.detalharAvaliacao = this.acao(async (req, res) => {
      res.json({ avaliacao: await moderacaoService.detalharAvaliacao(id(req)) });
    }, { erro: "Erro ao carregar avaliacao." });

    this.atualizarAvaliacao = this.acao(async (req, res) => {
      res.json({ avaliacao: await moderacaoService.atualizarAvaliacao(id(req), req.body) });
    }, { erro: "Erro ao atualizar avaliacao." });

    this.bloqueioAvaliacao = this.acao(async (req, res) => {
      res.json({ avaliacao: await moderacaoService.definirBloqueioAvaliacao(id(req), req.params.acao === "bloquear") });
    }, { erro: "Erro ao atualizar bloqueio da avaliação." });

    this.excluirAvaliacao = this.acao(async (req, res) => {
      await moderacaoService.excluirAvaliacao(id(req));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir avaliação." });

    this.listarDenuncias = this.acao(async (_req, res) => {
      res.json({ denuncias: await moderacaoService.listarDenuncias() });
    }, { erro: "Erro ao carregar denúncias." });

    this.anexoDenuncia = this.acao(async (req, res) => {
      const filename = path.basename(req.params.filename);
      res.sendFile(await defesaService.caminhoAnexo(id(req), filename, req.params.filename));
    }, { erro: "Não foi possível carregar o anexo.", log: "Erro ao carregar anexo da denúncia:" });

    this.atualizarDenuncia = this.acao(async (req, res) => {
      const denuncia = await moderacaoService.atualizarDenuncia(id(req), req.body);
      res.status(200).json({ denuncia, message: "Denúncia atualizada com sucesso." });
    }, erroDenuncia);

    /** Rota antiga: aceita "resolvida", "arquivada" e "aberta". */
    this.atualizarStatusLegado = this.acao(async (req, res) => {
      const status = AdminModeracaoService.statusLegado(id(req), req.body?.status);
      const denuncia = await moderacaoService.atualizarDenuncia(id(req), { ...req.body, status });
      res.status(200).json({ denuncia, message: "Denúncia atualizada com sucesso." });
    }, erroDenuncia);

    this.excluirDenuncia = this.acao(async (req, res) => {
      await moderacaoService.excluirDenuncia(id(req));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir denúncia." });
  }
}

module.exports = AdminModeracaoController;
