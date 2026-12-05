const BaseController = require("../core/BaseController");

const MENSAGEM_SOLICITACAO = "Se houver uma conta com este e-mail, você receberá as instruções. Caso o endereço ainda não esteja confirmado, confirme-o primeiro e solicite a recuperação novamente.";

class RecuperacaoSenhaController extends BaseController {
  constructor(recuperacaoService) {
    super();
    this.service = recuperacaoService;

    this.solicitar = async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const corpo = req.body || {};
      let emailNorm;
      try {
        emailNorm = this.service.validarSolicitacao(corpo);
      } catch (err) {
        return this.tratarErro(res, err);
      }
      try {
        await this.service.solicitar(emailNorm, corpo.tipo);
        return res.json({ ok: true, mensagem: MENSAGEM_SOLICITACAO });
      } catch {
        console.error("Falha ao solicitar recuperação de senha.");
        return res.status(503).json({ error: "Não foi possível concluir a solicitação. Tente novamente mais tarde." });
      }
    };

    this.confirmar = async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      const corpo = req.body || {};
      try {
        this.service.validarConfirmacao(corpo);
      } catch (err) {
        return this.tratarErro(res, err);
      }
      try {
        await this.service.confirmar(corpo);
        return res.json({ ok: true, mensagem: "Senha alterada com sucesso! Faça login novamente." });
      } catch (err) {
        if (err?.status === 400) return this.tratarErro(res, err);
        console.error("Falha ao gravar a nova senha.");
        return res.status(500).json({ error: "Não foi possível alterar a senha. Tente novamente." });
      }
    };
  }
}

module.exports = RecuperacaoSenhaController;
