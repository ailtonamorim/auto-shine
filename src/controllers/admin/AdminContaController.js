const BaseController = require("../../core/BaseController");

/** Clientes e parceiros no painel admin. */
class AdminContaController extends BaseController {
  constructor(contaService) {
    super();
    const id = (req) => Number(req.params.id);

    /** Ações de bloqueio e suspensão valem para "usuario" e "dono". */
    this.bloqueio = (tipo, mensagemErro) => this.acao(async (req, res) => {
      const conta = await contaService.definirBloqueio(tipo, id(req), req.params.acao === "bloquear");
      res.json({ [tipo]: conta });
    }, { erro: mensagemErro });

    this.suspensao = (tipo) => this.acao(async (req, res) => {
      const { conta, diasSuspensao } = await contaService.definirSuspensao(tipo, id(req), req.params.acao === "suspender");
      res.json({ [tipo]: conta, diasSuspensao });
    }, {
      tratar: (err) => (err?.code === "P2025" ? [404, { error: "Conta não encontrada." }] : undefined),
      erro: `Erro ao atualizar suspensão de ${tipo}.`,
      log: `Erro ao atualizar suspensão de ${tipo}:`,
    });

    this.listarUsuarios = this.acao(async (_req, res) => {
      res.json({ usuarios: await contaService.listarUsuarios() });
    }, { erro: "Erro ao carregar usuários." });

    this.detalharUsuario = this.acao(async (req, res) => {
      res.json({ usuario: await contaService.detalharUsuario(id(req)) });
    }, { erro: "Erro ao carregar usuario." });

    this.atualizarUsuario = this.acao(async (req, res) => {
      res.json({ usuario: await contaService.atualizarUsuario(id(req), req.body) });
    }, { erro: "Erro ao atualizar usuario." });

    this.excluirUsuario = this.acao(async (req, res) => {
      await contaService.excluirUsuario(id(req));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir usuário." });

    this.listarDonos = this.acao(async (_req, res) => {
      res.json({ donos: await contaService.listarDonos() });
    }, { erro: "Erro ao carregar parceiros." });

    this.detalharDono = this.acao(async (req, res) => {
      res.json({ dono: await contaService.detalharDono(id(req)) });
    }, { erro: "Erro ao carregar parceiro." });

    this.atualizarDono = this.acao(async (req, res) => {
      res.json({ dono: await contaService.atualizarDono(id(req), req.body) });
    }, { erro: "Erro ao atualizar parceiro." });

    this.excluirDono = this.acao(async (req, res) => {
      await contaService.excluirDono(id(req));
      res.json({ ok: true });
    }, { erro: "Erro ao excluir parceiro." });
  }
}

module.exports = AdminContaController;
