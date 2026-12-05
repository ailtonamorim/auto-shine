const BaseController = require("../core/BaseController");

/** Perfil do cliente (/api/profile). */
class PerfilController extends BaseController {
  constructor(perfilService) {
    super();
    this.service = perfilService;
    const id = (req) => Number(req.usuario.id);
    // Endereços: qualquer falha volta como 400 com a mensagem do erro (comportamento herdado da tela).
    const erroEndereco = (padrao, log) => (err) => {
      console.error(log, err);
      if (err?.name === "HttpError") return [err.status, err.corpo];
      return [400, { error: err.message || padrao }];
    };

    this.carregar = this.acao(async (req, res) => {
      res.json(await this.service.carregar(id(req)));
    }, { erro: "Não foi possível carregar o perfil do usuário.", log: "Erro ao buscar perfil do usuário:" });

    this.trocarFoto = this.acao(async (req, res) => {
      const user = await this.service.trocarFoto(id(req), req.body || {});
      res.json({ message: "Foto de perfil atualizada com sucesso.", fotoPerfilUrl: user.fotoPerfilUrl || "", user });
    }, { tratar: (err) => {
      if (err?.name === "HttpError") return undefined;
      console.error("Erro ao atualizar foto de perfil:", err);
      return [err?.status || 500, { error: err?.message || "Não foi possível atualizar a foto de perfil." }];
    } });

    this.removerFoto = this.acao(async (req, res) => {
      const user = await this.service.removerFoto(id(req));
      res.json({ message: "Foto de perfil removida com sucesso.", fotoPerfilUrl: "", user });
    }, { erro: "Não foi possível remover a foto de perfil.", log: "Erro ao remover foto de perfil:" });

    this.atualizarDados = this.acao(async (req, res) => {
      res.json({ message: "Dados pessoais atualizados com sucesso.", user: await this.service.atualizarDados(req.usuario, req.body || {}) });
    }, { erro: "Não foi possível atualizar os dados pessoais.", log: "Erro ao atualizar perfil do usuário:" });

    this.trocarSenha = this.acao(async (req, res) => {
      await this.service.trocarSenha(req.usuario, req.body || {});
      res.json({ message: "Senha atualizada com sucesso. Faça login novamente." });
    }, { erro: "Não foi possível atualizar a senha.", log: "Erro ao atualizar senha:" });

    this.adicionarEndereco = this.acao(async (req, res) => {
      const address = await this.service.adicionarEndereco(id(req), req.body);
      res.status(201).json({ message: "Endereço adicionado com sucesso.", address });
    }, { tratar: erroEndereco("Não foi possível adicionar o endereço.", "Erro ao criar endereço:") });

    this.atualizarEndereco = this.acao(async (req, res) => {
      const address = await this.service.atualizarEndereco(id(req), Number(req.params.id), req.body);
      res.json({ message: "Endereço atualizado com sucesso.", address });
    }, { tratar: erroEndereco("Não foi possível atualizar o endereço.", "Erro ao atualizar endereço:") });

    this.removerEndereco = this.acao(async (req, res) => {
      await this.service.removerEndereco(id(req), Number(req.params.id));
      res.json({ message: "Endereço removido com sucesso." });
    }, { erro: "Não foi possível remover o endereço.", log: "Erro ao remover endereço:" });
  }
}

module.exports = PerfilController;
