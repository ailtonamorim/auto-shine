const { montarDisponibilidadeLoja, validarHorario, duracaoReserva } = require("../utils/agenda");
const { minutoDia } = require("../utils/agenda-tempo");
const { erro, motivoObrigatorio, dadosEdicao, diferencas } = require("../utils/agendamento-edicao");
const { snapshotServico } = require("../utils/agendamento-snapshot");
const { validarOperacao, comRegras, antecedenciaMinutos } = require("../utils/agendamento-regras");
const { gerarCodigoRetirada, normalizarCodigoRetirada, codigoRetiradaValido, conflitoDeCodigo } = require("../utils/codigo-retirada");

const ATIVOS = new Set(["pendente", "confirmado"]);

/** Erro de concorrência: outra pessoa alterou o agendamento antes. */
function revisaoDesatualizada(mensagem) {
  return Object.assign(erro(409, mensagem), { code: "REVISAO_DESATUALIZADA" });
}

/**
 * Agendamentos de clientes e parceiros.
 *
 * `tipo` é "cliente" ou "parceiro" e `ator` identifica quem age:
 * { usuario } para o cliente e { dono } para o parceiro (dados da sessão).
 * Toda alteração passa por `registrar`, que trava a agenda da loja, confere a
 * revisão, grava o histórico e enfileira as notificações na mesma transação.
 */
class AgendamentoService {
  /**
   * @param {object} deps
   * @param {object} deps.agendamentos AgendamentoRepository
   * @param {object} deps.lojas LojaRepository
   * @param {object} deps.servicos ServicoLojaRepository
   * @param {Function} deps.comAgendaBloqueada transação com a agenda da loja travada
   * @param {Function} deps.enfileirarNotificacoes outbox de notificações
   * @param {Function} deps.sincronizarExpirados marca reservas vencidas como expiradas
   */
  constructor({ agendamentos, lojas, servicos, avaliacoes, notificacoes, comAgendaBloqueada, enfileirarNotificacoes, sincronizarExpirados }) {
    this.agendamentos = agendamentos;
    this.notificacoes = notificacoes;
    this.lojas = lojas;
    this.servicos = servicos;
    this.avaliacoes = avaliacoes;
    this.comAgendaBloqueada = comAgendaBloqueada;
    this.enfileirarNotificacoes = enfileirarNotificacoes;
    this.sincronizarExpirados = sincronizarExpirados;
  }

  /** Filtro que limita o acesso ao que pertence a quem está agindo. */
  static acesso(tipo, ator) {
    return tipo === "parceiro" ? { loja: { donoId: ator.dono.donoId } } : { usuarioId: ator.usuario.id };
  }

  static nomeDoAutor(tipo, ator) {
    return tipo === "parceiro" ? (ator.dono.nome || "Estabelecimento") : (ator.usuario.nome || "Cliente");
  }

  async buscar(idParam, tipo, ator, db) {
    const id = Number(idParam);
    if (!Number.isSafeInteger(id) || id < 1) throw erro(400, "ID inválido.");
    const ag = await this.agendamentos.buscarComLoja(id, AgendamentoService.acesso(tipo, ator), db);
    if (!ag) throw erro(404, "Agendamento não encontrado ou sem permissão.");
    return ag;
  }

  static verificarRevisao(ag, valor) {
    if (!Number.isInteger(valor) || valor !== ag.revisao) {
      throw revisaoDesatualizada("Este agendamento foi atualizado. Feche a edição e atualize a lista antes de tentar novamente.");
    }
  }

  /** Aplica a alteração com controle de concorrência, histórico e notificações. */
  async registrar(ag, dados, motivo, { tipo, ator, acao, excecaoPrazo }) {
    const { anterior, atual } = diferencas(ag, dados);
    if (!Object.keys(atual).length) throw erro(400, "Nenhuma informação foi alterada.");
    const acesso = AgendamentoService.acesso(tipo, ator);
    return this.comAgendaBloqueada(ag.lojaId, async (tx) => {
      const fresh = await this.buscar(ag.id, tipo, ator, tx);
      AgendamentoService.verificarRevisao(fresh, ag.revisao);
      if (fresh.status !== ag.status) throw erro(409, "O status mudou. Atualize a lista.");
      const now = new Date();
      const regra = validarOperacao(fresh, { tipo, acao, dados, excecaoPrazo, now });
      if ((dados.data && dados.data !== fresh.data) || (dados.hora && dados.hora !== fresh.hora)) {
        if (!duracaoReserva(fresh)) throw erro(400, "O parceiro precisa definir a duração desta reserva antiga antes de reagendar.");
        await validarHorario({ loja: fresh.loja, data: dados.data, hora: dados.hora, duracaoMinutos: duracaoReserva(fresh), ignorarId: fresh.id, db: tx });
      }
      const result = await this.agendamentos.atualizarVarios(
        { id: ag.id, revisao: ag.revisao, status: ag.status, ...acesso },
        { ...dados, revisao: { increment: 1 } },
        tx,
      );
      if (result.count !== 1) throw revisaoDesatualizada("O agendamento mudou enquanto você editava. Atualize a lista.");
      const autorNome = AgendamentoService.nomeDoAutor(tipo, ator);
      const motivoFinal = regra.excecaoUsada ? `[Exceção de prazo: ${regra.antecedenciaMinutos} min] ${motivo}` : motivo;
      await this.agendamentos.registrarAlteracao({
        agendamentoId: ag.id, autorTipo: tipo, autorNome, motivo: motivoFinal, anterior, atual,
        vistoClienteEm: tipo === "cliente" ? now : null,
        vistoParceiroEm: tipo === "parceiro" ? now : null,
      }, tx);
      // Outbox: a notificação confirma ou reverte junto com a alteração e o histórico.
      await this.enfileirarNotificacoes(tx, { agendamentoId: ag.id, autorTipo: tipo, autorNome, motivo: motivoFinal, anterior, atual, now });
      return this.agendamentos.buscarComDetalhes(ag.id, tx);
    });
  }

  /** Reserva feita pelo cliente; preço e duração gravados vêm do banco, não da tela. */
  async criar(usuario, corpo) {
    // O código é sorteado; se coincidir com um existente (raríssimo), a reserva é refeita com outro.
    for (let tentativa = 1; ; tentativa++) {
      try {
        return await this.criarComCodigo(usuario, corpo, gerarCodigoRetirada());
      } catch (err) {
        if (!conflitoDeCodigo(err) || tentativa === 3) throw err;
      }
    }
  }

  async criarComCodigo(usuario, corpo, codigoRetirada) {
    antecedenciaMinutos(); // Configuração inválida não pode falhar só depois de gravar a reserva.
    const lojaId = Number(corpo.lojaId), servicoId = Number(corpo.servicoId);
    if (!Number.isSafeInteger(lojaId) || lojaId < 1 || !Number.isSafeInteger(servicoId) || servicoId < 1) throw erro(400, "Selecione loja e serviço válidos.");
    const agendamento = await this.comAgendaBloqueada(lojaId, async (tx) => {
      // Loja bloqueada, pendente de aprovação, inativa ou de dono bloqueado não recebe reservas.
      const loja = await this.lojas.buscarDisponivel(lojaId, {}, tx);
      if (!loja) throw erro(404, "Loja não encontrada ou indisponível.");
      const dados = dadosEdicao(corpo, loja);
      const servico = await this.servicos.buscarDaLoja(servicoId, lojaId, tx);
      if (!servico) throw erro(404, "Serviço não encontrado nesta loja.");
      let snapshot;
      try { snapshot = snapshotServico(servico); }
      catch (err) {
        throw erro(400, `O estabelecimento precisa corrigir o cadastro deste serviço antes de receber reservas. ${err.message}`);
      }
      // A cotação exibida é apenas uma comparação; os dados salvos vêm do banco.
      const esperado = corpo.servicoEsperado;
      if (esperado !== undefined && (!esperado || esperado.nome !== servico.nome || esperado.preco !== servico.preco || esperado.duracao !== servico.duracao)) {
        throw Object.assign(erro(409, "O serviço mudou. Recarregue a página e confira o novo preço e a duração antes de confirmar."), { code: "SERVICO_ALTERADO" });
      }
      await validarHorario({ loja, ...dados, duracaoMinutos: snapshot.duracaoMinutos, db: tx });
      const novo = await this.agendamentos.criarComDetalhes({
        // valorServico alimenta os relatórios do painel admin; precoCentavos segue como valor histórico oficial.
        ...dados, ...snapshot, valorServico: servico.preco, lojaId, servicoId, usuarioId: usuario.id,
        nomeCliente: usuario.nome || null, emailCliente: usuario.email || null, lojaNome: loja.nome || null, codigoRetirada,
      }, tx);
      await this.enfileirarNotificacoes(tx, { agendamentoId: novo.id, evento: "criacao", autorTipo: "cliente", autorNome: usuario.nome || "Cliente" });
      return novo;
    });
    await this.avisarParceiro(agendamento, usuario);
    return comRegras(agendamento, "cliente");
  }

  /**
   * Aviso no sininho do painel do parceiro (além do e-mail da fila). Fica fora da
   * transação: se o aviso falhar, a reserva já gravada continua valendo.
   */
  async avisarParceiro(ag, usuario) {
    if (!this.notificacoes?.notificarLoja) return;
    try {
      const [ano, mes, dia] = String(ag.data || "").split("-");
      const quando = dia ? `${dia}/${mes}/${ano} às ${ag.hora}` : ag.hora;
      await this.notificacoes.notificarLoja({
        lojaId: ag.lojaId,
        titulo: "Novo agendamento",
        mensagem: `${usuario.nome || "Um cliente"} pediu ${ag.servicoNome || ag.servico?.nome || "um serviço"} para ${quando}. Confirme no painel.`,
        tipo: "NOVO_AGENDAMENTO",
        referenciaId: ag.id,
      });
    } catch (err) {
      console.error("Não foi possível avisar o parceiro no painel:", err.message);
    }
  }

  /** Lista do cliente ou do parceiro, já com reservas vencidas marcadas como expiradas. */
  async listar(tipo, ator) {
    const carregar = () => this.agendamentos.listarComDetalhes(AgendamentoService.acesso(tipo, ator));
    let agendamentos = await carregar();
    if (await this.sincronizarExpirados(agendamentos)) agendamentos = await carregar();
    const lista = agendamentos.map((ag) => comRegras(ag, tipo));
    if (tipo !== "cliente") return lista;
    // O cliente avalia cada loja uma vez: o botão "Avaliar" some nas lojas já avaliadas.
    const avaliadas = await this.lojasAvaliadas(ator.usuario.id);
    return lista.map((ag) => ({ ...ag, lojaJaAvaliada: avaliadas.has(ag.lojaId) }));
  }

  async lojasAvaliadas(usuarioId) {
    if (!this.avaliacoes || !Number.isSafeInteger(usuarioId)) return new Set();
    try {
      const feitas = await this.avaliacoes.listar({ where: { usuarioId }, select: { lojaId: true } });
      return new Set(feitas.map((a) => a.lojaId));
    } catch (err) {
      console.error("Não foi possível consultar as avaliações do cliente:", err.message);
      return new Set();
    }
  }

  async disponibilidadeParaReagendar(id, tipo, ator, data) {
    const ag = await this.buscar(id, tipo, ator);
    if (!comRegras(ag, tipo).regras.podeReagendar) throw erro(409, "O prazo para reagendar terminou ou esta reserva já foi encerrada.");
    const duracaoMinutos = duracaoReserva(ag);
    if (!duracaoMinutos) return { aberto: false, horarios: [], mensagem: "O parceiro precisa definir a duração desta reserva antiga antes de reagendar." };
    return montarDisponibilidadeLoja({ loja: ag.loja, data: String(data || ""), duracaoMinutos, ignorarId: ag.id });
  }

  /**
   * Reserva antiga sem duração: o parceiro informa os minutos. Substitui a ocupação conservadora
   * do dia por um intervalo menor (não aumenta ocupação) e não mexe no snapshot comercial.
   */
  async definirDuracao(id, ator, corpo) {
    const ag = await this.buscar(id, "parceiro", ator);
    AgendamentoService.verificarRevisao(ag, corpo.revisao);
    if (!ATIVOS.has(ag.status) || duracaoReserva(ag)) throw erro(400, "A duração só pode ser definida para reserva antiga ativa sem duração.");
    const minutos = corpo.duracaoAgendaMinutos;
    if (!Number.isInteger(minutos) || minutos < 1 || minutos > 1440 || minutoDia(ag.hora) + minutos > 1440) {
      throw erro(400, "Informe minutos inteiros positivos, com término até a meia-noite da data reservada.");
    }
    const motivo = motivoObrigatorio(corpo.motivo);
    const atualizado = await this.registrar(ag, { duracaoAgendaMinutos: minutos }, motivo, { tipo: "parceiro", ator, acao: "duracao", excecaoPrazo: corpo.excecaoPrazo });
    return comRegras(atualizado, "parceiro");
  }

  async editar(id, tipo, ator, corpo) {
    const ag = await this.buscar(id, tipo, ator);
    AgendamentoService.verificarRevisao(ag, corpo.revisao);
    if (!ATIVOS.has(ag.status)) throw erro(400, "Agendamentos finalizados, cancelados ou expirados não podem ser editados.");
    const motivo = motivoObrigatorio(corpo.motivo);
    const dados = dadosEdicao(corpo, ag.loja);
    // Reagendamento feito pelo cliente volta a depender da confirmação do parceiro.
    if (tipo === "cliente" && (dados.data !== ag.data || dados.hora !== ag.hora)) dados.status = "pendente";
    // Mudanças de pagamento/observação não perdem o horário atual se a agenda da loja mudou depois da reserva.
    const atualizado = await this.registrar(ag, dados, motivo, { tipo, ator, acao: "editar", excecaoPrazo: corpo.excecaoPrazo });
    return comRegras(atualizado, tipo);
  }

  async cancelar(id, tipo, ator, corpo) {
    const ag = await this.buscar(id, tipo, ator);
    AgendamentoService.verificarRevisao(ag, corpo.revisao);
    if (!ATIVOS.has(ag.status)) throw erro(400, "Este agendamento não pode ser cancelado.");
    const motivo = motivoObrigatorio(corpo.motivo);
    const atualizado = await this.registrar(ag, { status: "cancelado" }, motivo, { tipo, ator, acao: "cancelar", excecaoPrazo: corpo.excecaoPrazo });
    return comRegras(atualizado, tipo);
  }

  /** Parceiro confirma o agendamento. Finalizar exige o código de retirada; cancelar tem ação própria, com motivo. */
  async alterarStatus(id, ator, corpo) {
    const ag = await this.buscar(id, "parceiro", ator);
    AgendamentoService.verificarRevisao(ag, corpo.revisao);
    const status = corpo.status;
    if (status === "finalizado") throw erro(400, "Para finalizar, digite o código de retirada que o cliente recebeu.");
    if (status !== "confirmado") throw erro(400, "Use a ação de cancelamento com motivo.");
    if (!ATIVOS.has(ag.status)) throw erro(400, "Este agendamento já foi encerrado.");
    const atualizado = await this.registrar(ag, { status }, "Agendamento confirmado pelo estabelecimento.", { tipo: "parceiro", ator, acao: "status", excecaoPrazo: corpo.excecaoPrazo });
    return comRegras(atualizado, "parceiro");
  }

  /**
   * O cliente mostra o código ao buscar o veículo e o parceiro o digita: o agendamento é finalizado.
   * Só encontra agendamentos das lojas do próprio parceiro; códigos de outras lojas são "não encontrados".
   */
  async finalizarComCodigo(ator, valor) {
    const codigo = normalizarCodigoRetirada(valor);
    if (!codigoRetiradaValido(codigo)) throw erro(400, "Digite o código de retirada de 6 caracteres que o cliente recebeu.");
    const ag = await this.agendamentos.buscarPorCodigo(codigo, AgendamentoService.acesso("parceiro", ator));
    if (!ag) throw erro(404, "Código não encontrado nos agendamentos das suas lojas. Confira com o cliente.");
    if (ag.status === "finalizado") throw erro(409, "Este agendamento já foi finalizado.");
    if (!ATIVOS.has(ag.status)) throw erro(409, `Este agendamento está ${ag.status} e não pode ser finalizado.`);
    const atualizado = await this.registrar(ag, { status: "finalizado" }, "Retirada confirmada com o código do cliente.", { tipo: "parceiro", ator, acao: "retirada" });
    return comRegras(atualizado, "parceiro");
  }

  /** Marca como vistos só os eventos mostrados na tela; eventos novos simultâneos continuam não lidos. */
  async marcarAlteracoesLidas(id, tipo, ator, ids) {
    const ag = await this.buscar(id, tipo, ator);
    if (!Array.isArray(ids) || ids.length > 500 || ids.some((x) => !Number.isSafeInteger(x) || x < 1)) throw erro(400, "Lista de alterações inválida.");
    const campo = tipo === "cliente" ? "vistoClienteEm" : "vistoParceiroEm";
    await this.agendamentos.marcarAlteracoesVistas(
      { agendamentoId: ag.id, id: { in: ids }, [campo]: null, autorTipo: { not: tipo } },
      { [campo]: new Date() },
    );
  }
}

module.exports = AgendamentoService;
