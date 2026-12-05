const BaseController = require("../core/BaseController");

class VerificacaoEmailController extends BaseController {
  constructor(verificacaoService) {
    super();
    this.service = verificacaoService;

    this.solicitar = this.acao(async (req, res) => {
      await this.service.solicitar(req.body || {});
      res.json({ ok: true, mensagem: this.service.mensagem });
    }, { status: 503, erro: "Não foi possível solicitar a confirmação. Tente novamente mais tarde." });

    // GET não consome links: scanners de e-mail não ativam contas automaticamente.
    this.confirmar = this.acao(async (req, res) => {
      await this.service.confirmar(req.body || {});
      res.json({ ok: true, mensagem: "E-mail confirmado! Agora você pode entrar ou recuperar sua senha." });
    }, { status: 503, erro: "Não foi possível confirmar agora. Tente novamente." });

    this.vincular = this.acao(async (req, res) => {
      await this.service.vincularEmailDono(req.body || {});
      res.json({ ok: true, mensagem: "E-mail vinculado. Confira sua caixa de entrada para confirmá-lo." });
    }, {
      tratar: (err) => err?.code === "P2002" ? [409, { error: "Este e-mail já está em uso." }] : undefined,
      status: 503,
      erro: "Não foi possível vincular o e-mail agora.",
    });
  }
}

module.exports = VerificacaoEmailController;
