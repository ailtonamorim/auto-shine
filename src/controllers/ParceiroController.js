const BaseController = require("../core/BaseController");
const AuthController = require("./AuthController");

/** Área do parceiro (/api/dono). */
class ParceiroController extends BaseController {
  constructor({ parceiroService, verificacao, cookies }) {
    super();
    this.service = parceiroService;

    this.cadastrar = this.acao(async (req, res) => {
      const dono = await this.service.cadastrar(req.body);
      return verificacao.responderCadastroPendente(res, dono, "dono");
    }, { tratar: AuthController.erroCadastro("Não foi possível cadastrar. Confira se o login ou e-mail já está em uso.", "Erro no cadastro do dono:") });

    this.entrar = this.acao(async (req, res) => {
      const { token, dono } = await this.service.entrar(req.body);
      cookies.setAuthCookie(res, token);
      res.json({ token, dono });
    }, { log: "Erro no login do dono:" });

    this.perfil = this.acao(async (req, res) => {
      res.json({ dono: await this.service.perfil(req.dono.donoId) });
    });

    this.atualizarPerfil = this.acao(async (req, res) => {
      const { dono, token } = await this.service.atualizarPerfil(req.dono.donoId, req.body);
      res.json({ dono, token, message: "Perfil do parceiro atualizado com sucesso." });
    }, { log: "Erro ao atualizar perfil do dono:" });

    this.notificacoes = this.acao(async (req, res) => {
      res.json(await this.service.notificacoesDoDono(req.dono.donoId));
    }, { erro: "Erro ao carregar notificações.", log: "Erro ao carregar notificações do parceiro:" });

    this.marcarNotificacaoLida = this.acao(async (req, res) => {
      await this.service.marcarNotificacaoLida(req.dono.donoId, Number(req.params.id));
      res.json({ ok: true, message: "Notificação marcada como lida." });
    }, { erro: "Erro ao atualizar notificação.", log: "Erro ao marcar notificação como lida:" });

    this.denuncias = this.acao(async (req, res) => {
      res.json({ denuncias: await this.service.denunciasRecebidas(req.dono.donoId) });
    }, { erro: "Erro ao carregar denúncias recebidas.", log: "Erro ao carregar denúncias do parceiro:" });
  }
}

module.exports = ParceiroController;
