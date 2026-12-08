const BaseController = require("../core/BaseController");

/** Login do cliente (e-mail/senha e Google) e sessão. */
class AuthController extends BaseController {
  constructor({ clienteAuthService, googleAuthService, verificacao, passport, cookies }) {
    super();
    this.clientes = clienteAuthService;
    this.google = googleAuthService;
    this.verificacao = verificacao;
    this.passport = passport;
    this.cookies = cookies;

    this.iniciarGoogle = (req, res, next) => {
      req.session.returnTo = this.google.retornoSeguro(req.query.next);
      req.session.parceiro = req.query.parceiro === "1";
      // Parceiro: "cadastro" cria a conta (com o CNPJ informado antes); "login" só entra.
      req.session.modoGoogle = req.query.modo === "cadastro" ? "cadastro" : "login";
      req.session.cnpjGoogle = String(req.query.cnpj || "").replace(/\D/g, "").slice(0, 14) || null;
      if (!this.google.configurado) return res.redirect(this.google.destinoNaoConfigurado(req.session.parceiro));
      this.passport.authenticate("google", { scope: ["profile", "email"] })(req, res, next);
    };

    this.retornoGoogle = (req, res, next) => {
      const returnTo = this.google.retornoSeguro(req.session.returnTo);
      const parceiro = Boolean(req.session.parceiro);
      delete req.session.returnTo;
      const modo = req.session.modoGoogle;
      const cnpj = req.session.cnpjGoogle;
      delete req.session.parceiro;
      delete req.session.modoGoogle;
      delete req.session.cnpjGoogle;
      if (!this.google.configurado) return res.redirect(this.google.destinoNaoConfigurado(parceiro));

      this.passport.authenticate("google", { failureRedirect: this.google.destinoFalha(parceiro) })(req, res, async () => {
        try {
          const { token, destino } = await this.google.concluir(req.user || {}, { parceiro, returnTo, modo, cnpj });
          if (token) this.cookies.setAuthCookie(res, token);
          res.redirect(destino);
        } catch (err) {
          console.error(parceiro ? "Erro no Google auth do dono:" : "Erro no Google auth do cliente:", err);
          res.redirect(this.google.destinoFalha(parceiro));
        }
      });
    };

    // Sair pelo menu do cliente encerra só a conta de cliente; parceiro e admin logados
    // em outras abas continuam.
    this.sair = (req, res, next) => {
      this.cookies.clearAuthCookie(res, "client", { req, contaId: req.query.conta });
      req.logout((err) => {
        if (err) return next(err);
        req.session.destroy(() => res.redirect("/index.html"));
      });
    };

    this.sairApi = (req, res) => {
      this.cookies.clearAuthCookie(res, String(req.query.papel || ""), { req, contaId: req.query.conta });
      res.status(204).end();
    };

    // O token já foi conferido pelo middleware (assinatura, versão do login, bloqueio).
    this.renovarSessao = (req, res) => {
      this.cookies.setAuthCookie(res, String(req.headers.authorization || "").slice(7));
      res.status(204).end();
    };

    this.eu = (req, res) => res.json({ authenticated: true, user: { id: req.usuario.id, nome: req.usuario.nome, email: req.usuario.email } });

    this.configuracao = (_req, res) => res.json({ googleOAuthConfigured: this.google.configurado });

    this.cadastrar = this.acao(async (req, res) => {
      const usuario = await this.clientes.cadastrar(req.body);
      return this.verificacao.responderCadastroPendente(res, usuario, "usuario");
    }, { tratar: AuthController.erroCadastro("Não foi possível cadastrar. Confira se o e-mail ou CPF já está em uso.", "Erro no cadastro:") });

    this.entrar = this.acao(async (req, res) => {
      const { token, user } = await this.clientes.entrar(req.body);
      this.cookies.setAuthCookie(res, token);
      res.json({ token, user });
    }, { erro: "Erro interno ao fazer login.", log: "Erro no login:" });
  }

  /**
   * Erros do cadastro: validações respondem como lançadas; e-mail indisponível (503) mostra o motivo;
   * conflito no banco (P2002) vira 409; o resto vira 500 com a mensagem genérica.
   */
  static erroCadastro(mensagem, log) {
    return (err) => {
      if (err?.name === "HttpError") return [err.status, err.corpo];
      console.error(log, err);
      return [err.status || (err.code === "P2002" ? 409 : 500), { error: err.status === 503 ? err.message : mensagem }];
    };
  }
}

module.exports = AuthController;
