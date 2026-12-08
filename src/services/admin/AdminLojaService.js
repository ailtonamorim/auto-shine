const bcrypt = require("bcrypt");
const HttpError = require("../../core/HttpError");
const { normalizarLoginDono, normalizarCnpj, cnpjTemDigitoValido } = require("../../utils/validators");
const { erroSenha, dadosTrocaSenha } = require("../../utils/senha");
const { snapshotServico, duracaoCadastroValida } = require("../../utils/agendamento-snapshot");
const { configuracaoAgenda } = require("../../utils/agenda");
const { prepararLojaAdmin, prepararServicosAdmin } = require("../../utils/loja");

const STATUS_SAUDE = ["healthy", "warning", "critical"];
const STATUS_APROVACAO = ["pendente", "aprovada", "rejeitada"];
const DIAS_INATIVACAO = 30;
const DIA_MS = 24 * 60 * 60 * 1000;

const idValido = (id) => Number.isInteger(id) && id >= 1;

/** Gestão de lojas pelo admin: filtros, edição completa, aprovação, bloqueio e inativação. */
class AdminLojaService {
  /**
   * @param {object} deps
   * @param {object} deps.lojas LojaRepository
   * @param {object} deps.donos DonoRepository
   * @param {object} deps.servicos ServicoLojaRepository
   * @param {object} deps.relatorios RelatorioAdminRepository
   * @param {Function} deps.bloquearAgenda trava a agenda da loja dentro da transação
   */
  constructor({ lojas, donos, servicos, relatorios, notificacoes, bloquearAgenda, avisos = null }) {
    // Avisa o parceiro (e-mail e sininho) de cada ação do admin sobre a loja.
    this.avisos = avisos;
    this.lojas = lojas;
    this.notificacoes = notificacoes;
    this.donos = donos;
    this.servicos = servicos;
    this.relatorios = relatorios;
    this.bloquearAgenda = bloquearAgenda;
  }

  /** Valida os filtros antes de consultar (saúde, aprovação e bloqueio). */
  filtros({ health, healthStatus, statusAprovacao, bloqueado }) {
    const saude = health === undefined ? healthStatus : health;
    const saudeNormalizada = typeof saude === "string" ? saude.toLowerCase() : saude;
    if (saude !== undefined && !STATUS_SAUDE.includes(saudeNormalizada)) throw new HttpError(400, "Filtro de saúde inválido.");
    if (statusAprovacao && !STATUS_APROVACAO.includes(statusAprovacao)) throw new HttpError(400, "Filtro de aprovação inválido.");
    if (bloqueado !== undefined && !["true", "false"].includes(bloqueado)) throw new HttpError(400, "Filtro de bloqueio inválido.");
    const where = {
      ...(statusAprovacao ? { statusAprovacao } : {}),
      ...(bloqueado !== undefined ? { bloqueado: bloqueado === "true" } : {}),
    };
    return { where, saude: saude !== undefined ? saudeNormalizada : undefined };
  }

  /** Lista filtrada e contagem por saúde (a contagem ignora o filtro de saúde). */
  async listar({ where, saude }) {
    const [lojas, contagemPorSaude] = await Promise.all([
      this.lojas.listar({
        where: { ...where, ...(saude !== undefined ? { healthStatus: saude } : {}) },
        include: { dono: { select: { id: true, nome: true, login: true, email: true, cnpj: true, bloqueado: true } }, servicos: true, _count: { select: { servicos: true, avaliacoes: { where: { bloqueado: false } } } }, avaliacoes: { where: { bloqueado: false }, select: { nota: true } } },
        orderBy: { createdAt: "desc" },
      }),
      this.lojas.tabela().groupBy({ by: ["healthStatus"], where, _count: { _all: true } }),
    ]);
    const healthCounts = { healthy: 0, warning: 0, critical: 0 };
    contagemPorSaude.forEach((item) => {
      if (Object.prototype.hasOwnProperty.call(healthCounts, item.healthStatus)) healthCounts[item.healthStatus] = item._count._all;
    });
    return { lojas, healthCounts };
  }

  async favoritadas() {
    const lojas = await this.relatorios.lojasFavoritadas();
    const totalFavoritos = lojas.reduce((acc, loja) => acc + loja.totalFavoritos, 0);
    return { lojas, totalLojasFavoritadas: lojas.length, totalFavoritos };
  }

  async detalhar(id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const loja = await this.lojas.buscarPorId(id, {
      include: { dono: { select: { id: true, nome: true, login: true, cnpj: true } }, servicos: { orderBy: { id: "asc" } }, avaliacoes: { select: { nota: true } } },
    });
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    return loja;
  }

  /** Dados do parceiro que o admin pode editar junto com a loja. */
  async dadosDoDono(atual, donoInput) {
    const nome = String(donoInput?.nome || atual.dono.nome).trim();
    const login = normalizarLoginDono(donoInput?.login || atual.dono.login);
    const cnpj = normalizarCnpj(donoInput?.cnpj ?? atual.dono.cnpj);
    const cnpjAlterado = cnpj !== (atual.dono.cnpj || "");
    if (!nome || !login) throw new HttpError(400, "Informe nome e login do parceiro.");
    if (login.length < 4) throw new HttpError(400, "Login do parceiro deve ter pelo menos 4 caracteres.");
    if (cnpjAlterado && cnpj && !cnpjTemDigitoValido(cnpj)) throw new HttpError(400, "CNPJ inválido.");
    if (login !== atual.dono.login) {
      const existente = await this.donos.buscarPorLogin(login);
      if (existente && existente.id !== atual.donoId) throw new HttpError(409, "Este login ja pertence a outro parceiro.");
    }
    if (cnpj && cnpjAlterado) {
      const existente = await this.donos.buscarPorCnpj(cnpj);
      if (existente && existente.id !== atual.donoId) throw new HttpError(409, "Este CNPJ ja pertence a outro parceiro.");
    }
    const dados = { nome, login, cnpj: cnpj || null };
    const novaSenha = String(donoInput?.senha || "");
    if (novaSenha) {
      const erroSenhaNova = erroSenha(novaSenha);
      if (erroSenhaNova) throw new HttpError(400, erroSenhaNova);
      Object.assign(dados, dadosTrocaSenha(await bcrypt.hash(novaSenha, 10)));
    }
    return dados;
  }

  /** Edita parceiro, loja e serviços numa só transação, com a agenda da loja travada. */
  async atualizar(id, { dono: donoInput, loja: lojaInput, servicos: servicosInput } = {}) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const atual = await this.lojas.buscarPorId(id, { include: { dono: true } });
    if (!atual) throw new HttpError(404, "Loja não encontrada.");

    const donoUpdate = await this.dadosDoDono(atual, donoInput);
    const lojaData = prepararLojaAdmin({ ...atual, ...(lojaInput || {}) });
    const servicos = prepararServicosAdmin(servicosInput);
    if (Array.isArray(servicosInput) && !servicos.length) throw new HttpError(400, "Adicione pelo menos um serviço para a loja.");
    for (const servico of servicos) {
      snapshotServico(servico);
      if (!servico.nome || !servico.descricao || !servico.duracao || !Number.isFinite(servico.preco) || servico.preco < 0) {
        throw new HttpError(400, "Preencha nome, descrição, preço e duração dos serviços.");
      }
    }

    const salva = await this.lojas.transacao(async (tx) => {
      await this.bloquearAgenda(tx, id);
      const lojaAtual = await this.lojas.buscarPorId(id, {}, tx);
      Object.assign(lojaData, configuracaoAgenda(lojaInput || {}, lojaAtual));
      if (lojaInput?.agendaDias === undefined) lojaData.agendaDias = lojaAtual.agendaDias;
      if (lojaInput?.agendaHorarios === undefined) lojaData.agendaHorarios = lojaAtual.agendaHorarios;
      await this.donos.atualizar(atual.donoId, donoUpdate, {}, tx);
      const loja = await this.lojas.atualizar(id, lojaData, {}, tx);
      const idsMantidos = await this.salvarServicos(id, servicos, tx);
      if (Array.isArray(servicosInput)) await this.removerServicosAusentes(id, idsMantidos, tx);
      return this.lojas.buscarPorId(loja.id, { include: { dono: true, servicos: true } }, tx);
    });
    await this.avisos?.avisar("loja", id, {
      titulo: "Sua loja foi editada pela administração",
      mensagem: `A equipe AutoShine atualizou os dados de ${salva.nome}${Array.isArray(servicosInput) ? " e a lista de serviços" : ""}${donoInput?.senha ? ". A senha da sua conta também foi trocada: entre de novo com a nova senha" : ""}. Confira no painel do parceiro.`,
    });
    return salva;
  }

  /** Atualiza os serviços com id e cria os novos; devolve os ids que continuam na loja. */
  async salvarServicos(lojaId, servicos, tx) {
    const idsMantidos = [];
    for (const servico of servicos) {
      const { id: servicoId, ...dados } = servico;
      if (servicoId) {
        const existente = await this.servicos.buscarDaLoja(servicoId, lojaId, tx);
        if (existente) {
          // Duração alterada só no formato HH:MM; a antiga, sem mudança, continua aceita.
          if (dados.duracao !== existente.duracao) duracaoCadastroValida(dados.duracao);
          await this.servicos.atualizar(servicoId, dados, {}, tx);
          idsMantidos.push(servicoId);
        }
      } else {
        duracaoCadastroValida(dados.duracao);
        const criado = await this.servicos.criar({ ...dados, lojaId }, {}, tx);
        idsMantidos.push(criado.id);
      }
    }
    return idsMantidos;
  }

  /** Remove serviços que saíram do formulário, exceto se já tiverem reservas. */
  async removerServicosAusentes(lojaId, idsMantidos, tx) {
    const removidos = { lojaId, ...(idsMantidos.length ? { id: { notIn: idsMantidos } } : {}) };
    const comAgendamento = await this.servicos.buscarPrimeiro({ ...removidos, agendamentos: { some: {} } }, { select: { nome: true } }, tx);
    if (comAgendamento) {
      throw new HttpError(400, `O serviço "${comAgendamento.nome}" possui agendamentos e não pode ser removido pelo editor admin.`);
    }
    await this.servicos.removerVarios(removidos, tx);
  }

  async definirBloqueio(id, bloqueado) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const loja = await this.lojas.atualizar(id, { bloqueado, inativoAte: null });
    await this.avisos?.avisar("loja", id, bloqueado
      ? { titulo: "Sua loja foi bloqueada", mensagem: `A equipe AutoShine bloqueou ${loja.nome}. Enquanto o bloqueio durar, ela não aparece para os clientes nem recebe agendamentos. Fale com o suporte para saber mais.` }
      : { titulo: "Sua loja foi desbloqueada", mensagem: `${loja.nome} foi desbloqueada pela equipe AutoShine e voltou a aparecer para os clientes.` });
    return loja;
  }

  /**
   * Aprova a loja e avisa o parceiro no sininho do painel e por e-mail (fila notificacao_fila).
   * Falha no aviso não desfaz a aprovação.
   */
  async aprovar(id) {
    if (!idValido(id)) throw new HttpError(400, "ID invalido.");
    const anterior = await this.lojas.buscarPorId(id, { include: { dono: { select: { nome: true, email: true } } } });
    if (!anterior) throw new HttpError(404, "Loja não encontrada.");
    const loja = await this.lojas.atualizar(id, { statusAprovacao: "aprovada" });
    if (anterior.statusAprovacao === "aprovada") return loja;
    try {
      await this.lojas.transacao(async (tx) => {
        await this.notificacoes?.notificarLoja({
          lojaId: loja.id,
          titulo: "Loja aprovada",
          mensagem: `${loja.nome} foi aprovada pela administração e já aparece para os clientes.`,
          tipo: "LOJA_APROVADA",
        }, tx);
        if (anterior.dono?.email) {
          await this.notificacoes?.enfileirarEmail?.({
            eventoId: `loja:${loja.id}:aprovada:${Date.now()}`,
            tipo: "LOJA_APROVADA",
            destinatarioEmail: anterior.dono.email,
            destinatarioTipo: "ESTABELECIMENTO",
            payload: { destinatarioNome: anterior.dono.nome || "Parceiro", loja: { nome: loja.nome, endereco: loja.endereco || null } },
          }, tx);
        }
      });
    } catch (err) {
      console.error("Não foi possível avisar o parceiro da aprovação:", err.message);
    }
    return loja;
  }

  /** Tira a loja da vitrine por 30 dias sem bloqueá-la. */
  async inativar(id) {
    if (!idValido(id)) throw new HttpError(400, "ID invalido.");
    const inativoAte = new Date(Date.now() + DIAS_INATIVACAO * DIA_MS);
    const loja = await this.lojas.atualizar(id, { bloqueado: false, inativoAte });
    await this.avisos?.avisar("loja", id, {
      titulo: `Sua loja foi inativada por ${DIAS_INATIVACAO} dias`,
      mensagem: `A equipe AutoShine tirou ${loja.nome} da vitrine até ${inativoAte.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Nesse período ela não aparece para os clientes.`,
    });
    return { loja, inativoAte, diasInativacao: DIAS_INATIVACAO };
  }
}

module.exports = AdminLojaService;
