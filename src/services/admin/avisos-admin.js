/**
 * Avisos das ações do admin: quando o admin edita, bloqueia, suspende, reativa ou exclui
 * uma conta ou uma loja, a pessoa atingida recebe um e-mail (pela fila notificacao_fila,
 * o mesmo caminho dos e-mails de agendamento) e, se for parceiro, um aviso no sininho
 * do painel de cada loja dele.
 *
 * O aviso nunca desfaz nem atrasa a ação: uma falha aqui só fica registrada no log.
 */
class AvisosAdmin {
  /**
   * @param {object} deps
   * @param {object} deps.notificacoes NotificacaoRepository (enfileirarEmail, notificarLoja)
   * @param {object} deps.usuarios UsuarioRepository
   * @param {object} deps.donos DonoRepository
   * @param {object} deps.lojas LojaRepository
   */
  constructor({ notificacoes, usuarios, donos, lojas }) {
    this.notificacoes = notificacoes;
    this.usuarios = usuarios;
    this.donos = donos;
    this.lojas = lojas;
  }

  /** Busca os dados de contato antes de uma exclusão (depois dela não há mais o que ler). */
  async contato(tipo, id) {
    try {
      if (tipo === "usuario") return await this.usuarios.buscarPorId(id, { select: { id: true, nome: true, email: true } });
      if (tipo === "dono") return await this.donos.buscarPorId(id, { select: { id: true, nome: true, email: true } });
      if (tipo === "loja") return await this.lojas.buscarPorId(id, { select: { id: true, nome: true, donoId: true, dono: { select: { id: true, nome: true, email: true } } } });
    } catch (err) {
      console.error("Aviso do admin: não foi possível ler o contato:", err.message);
    }
    return null;
  }

  /**
   * @param {"usuario"|"dono"|"loja"} tipo quem foi atingido pela ação
   * @param {number} id
   * @param {{ titulo: string, mensagem: string, contato?: object, sininho?: boolean }} aviso
   *   contato: dados lidos antes (obrigatório em exclusões); sininho: false quando a loja deixou de existir.
   */
  async avisar(tipo, id, { titulo, mensagem, contato = null, sininho = true }) {
    try {
      const alvo = contato || await this.contato(tipo, id);
      if (!alvo) return;
      const pessoa = tipo === "loja" ? alvo.dono : alvo;
      const destinatarioTipo = tipo === "usuario" ? "CLIENTE" : "ESTABELECIMENTO";
      if (pessoa?.email && this.notificacoes?.enfileirarEmail) {
        // Tipo ALTERACAO_ADMIN da fila; "acaoAdmin" no payload escolhe o modelo de e-mail
        // sobre a conta ou a loja (e não o de agendamento).
        await this.notificacoes.enfileirarEmail({
          eventoId: `admin:${tipo}:${id}:${Date.now()}`,
          tipo: "ALTERACAO_ADMIN",
          destinatarioEmail: pessoa.email,
          destinatarioTipo,
          payload: { acaoAdmin: true, destinatarioNome: pessoa.nome || (tipo === "usuario" ? "Cliente" : "Parceiro"), titulo, mensagem, loja: tipo === "loja" ? { nome: alvo.nome } : null },
        });
      }
      if (!sininho || tipo === "usuario" || !this.notificacoes?.notificarLoja) return;
      // Sininho do parceiro: na loja atingida, ou em todas as lojas da conta atingida.
      const lojas = tipo === "loja"
        ? [{ id: alvo.id }]
        : await this.lojas.listar({ where: { donoId: id }, select: { id: true } });
      for (const loja of lojas) {
        // O sininho guarda o tipo como texto livre: "ACAO_ADMIN" não precisa de migração.
        await this.notificacoes.notificarLoja({ lojaId: loja.id, titulo, mensagem, tipo: "ACAO_ADMIN" });
      }
    } catch (err) {
      console.error("Não foi possível avisar sobre a ação do admin:", err.message);
    }
  }
}

module.exports = AvisosAdmin;
