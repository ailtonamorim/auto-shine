const HttpError = require("../core/HttpError");
const { coordenadasValidas, imagemLojaValida, serializarFotosAdicionais, serializarListaTexto, normalizarListaTexto, normalizarCnpj, cnpjTemDigitoValido } = require("../utils/validators");
const { imagemModerada: imagemModeradaPadrao } = require("../utils/imagem");
const { serializarAgendaDias, serializarAgendaHorarios, configuracaoAgenda } = require("../utils/agenda");
const { snapshotServico, precoEmCentavos, duracaoCadastroValida } = require("../utils/agendamento-snapshot");
const { erro } = require("../utils/agendamento-edicao");
const { politicaAgendamento } = require("../utils/agendamento-regras");

const FORMAS_PAGAMENTO_PADRAO = "Pix, Cartão, Dinheiro";
const POLITICA_PADRAO = "Cancelamentos e reagendamentos podem ser feitos até 2 horas antes do horário marcado.";
const ERRO_FOTOS = "Fotos devem ser URLs http/https ou arquivos em assets/img.";

/** Valida preço e duração do serviço (lança erro 400 com a mensagem do problema). */
function validarServico(servico) {
  snapshotServico(servico);
  return servico;
}

/** Dados de um serviço vindos do formulário de cadastro da loja (aceita nomes em inglês do app). */
function servicoDoCadastro(s) {
  return validarServico({
    nome: s.name || s.nome || "",
    descricao: s.description || s.descricao || "",
    preco: precoEmCentavos(s.price ?? s.preco) / 100,
    duracao: duracaoCadastroValida(s.duration || s.duracao || ""),
    inclusos: s.inclusos || null,
    etapas: s.etapas || null,
    produtos: s.produtos || null,
    orientacoes: s.orientacoes || null,
    garantia: s.garantia || null,
  });
}

/** Lojas: vitrine pública, disponibilidade e gestão pelo parceiro. */
class LojaService {
  /**
   * @param {object} deps
   * @param {object} deps.lojas LojaRepository
   * @param {object} deps.servicos ServicoLojaRepository
   * @param {object} deps.agendamentos AgendamentoRepository
   * @param {object} deps.agenda funções de agenda (montarDisponibilidadeLoja, comAgendaBloqueada)
   * @param {Function} deps.excluirLoja remove a loja e os dados ligados a ela
   */
  constructor({ lojas, servicos, agendamentos, agenda, excluirLoja, imagemModerada = imagemModeradaPadrao, consultarCnpj = null }) {
    this.imagemModerada = imagemModerada;
    // Consulta à Receita (BrasilAPI). Sem ela (testes), valem só os dígitos verificadores.
    this.consultarCnpj = consultarCnpj;
    this.lojas = lojas;
    this.servicos = servicos;
    this.agendamentos = agendamentos;
    this.agenda = agenda;
    this.excluirLoja = excluirLoja;
  }

  /** Inclui o texto da política de cancelamento que vale de fato na plataforma. */
  static comPolitica(loja) {
    return { ...loja, politicaCancelamentoEfetiva: politicaAgendamento().texto };
  }

  async listarPublicas() {
    return (await this.lojas.listarDisponiveis()).map(LojaService.comPolitica);
  }

  async listarDoDono(donoId) {
    return (await this.lojas.listarDoDono(donoId)).map(LojaService.comPolitica);
  }

  async detalhar(id) {
    if (!id) throw new HttpError(400, "ID de loja invalido.");
    const loja = await this.lojas.buscarDisponivelComDetalhes(id);
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    return LojaService.comPolitica(loja);
  }

  /** Horários livres para um serviço numa data (só lojas que recebem reservas). */
  async disponibilidade(lojaId, { servicoId, data, ignorarAgendamentoId }) {
    if (!Number.isSafeInteger(lojaId) || lojaId < 1 || !Number.isSafeInteger(servicoId) || servicoId < 1) throw erro(400, "Selecione uma loja e um serviço válidos.");
    if (ignorarAgendamentoId !== undefined) throw erro(400, "Use a consulta autenticada do agendamento para reagendar.");
    const loja = await this.lojas.buscarDisponivel(lojaId);
    if (!loja) throw erro(404, "Loja não encontrada.");
    const servico = await this.servicos.buscarDaLoja(servicoId, lojaId);
    if (!servico) throw erro(404, "Serviço não encontrado nesta loja.");
    const { duracaoMinutos } = snapshotServico(servico);
    return this.agenda.montarDisponibilidadeLoja({ loja, data: String(data || ""), duracaoMinutos });
  }

  /**
   * Foto, capa e fotos adicionais passam pela moderação de conteúdo.
   * As que já estavam salvas na loja continuam aceitas, para não travar a edição.
   */
  async fotosModeradas(corpo = {}, atual = null) {
    const anteriores = atual ? [atual.fotoUrl, atual.capaUrl, ...normalizarListaTexto(atual.fotosAdicionais)] : [];
    const moderar = (valor) => this.imagemModerada(valor, { anteriores, escopo: "loja" });
    const resultado = { ...corpo };
    if (corpo.fotoUrl !== undefined && corpo.fotoUrl !== null) resultado.fotoUrl = await moderar(corpo.fotoUrl);
    if (corpo.capaUrl) resultado.capaUrl = await moderar(corpo.capaUrl);
    if (corpo.fotosAdicionais !== undefined) {
      resultado.fotosAdicionais = [];
      for (const foto of normalizarListaTexto(corpo.fotosAdicionais).slice(0, 6)) resultado.fotosAdicionais.push(await moderar(foto));
    }
    return resultado;
  }

  /**
   * CNPJ da loja: obrigatório e válido. Um parceiro pode ter várias lojas (cada uma com o seu CNPJ),
   * mas não pode usar o CNPJ de uma loja de outro parceiro.
   */
  async cnpjDaLoja(donoId, valor, lojaId = null) {
    const cnpj = normalizarCnpj(valor);
    if (!cnpj) throw new HttpError(400, "Informe o CNPJ da loja.");
    if (!cnpjTemDigitoValido(cnpj)) throw new HttpError(400, "CNPJ da loja inválido.");
    const emUso = await this.lojas.buscarPrimeiro({ cnpj, donoId: { not: donoId }, ...(lojaId ? { id: { not: lojaId } } : {}) });
    if (emUso) throw new HttpError(409, "Este CNPJ já pertence a uma loja de outro parceiro.");
    if (this.consultarCnpj) {
      let consulta = null;
      try { consulta = await this.consultarCnpj(cnpj); } catch (err) {
        // BrasilAPI fora do ar: não trava o cadastro (os dígitos já foram conferidos).
        console.warn(`Aviso: não foi possível consultar o CNPJ da loja na BrasilAPI: ${err.message}`);
      }
      if (consulta && consulta.valido === false) throw new HttpError(400, "CNPJ da loja não encontrado na Receita Federal.");
    }
    return cnpj;
  }

  /** Nova loja entra como "pendente" até o admin aprovar. */
  async criar(donoId, corpoRecebido) {
    const corpo = await this.fotosModeradas(corpoRecebido);
    const { nome, descricao, endereco, latitude, longitude, precoMedio, categoria, fotoUrl, capaUrl, servicos, agendaDias, agendaHorarios, fotosAdicionais, formasPagamento, politicaCancelamento } = corpo;
    if (!nome || !descricao || !endereco || !fotoUrl) throw new HttpError(400, "Preencha todos os campos obrigatórios.");
    const cnpj = await this.cnpjDaLoja(donoId, corpo.cnpj);
    const latitudeNum = Number(latitude);
    const longitudeNum = Number(longitude);
    if (!coordenadasValidas(latitudeNum, longitudeNum)) throw new HttpError(400, "Latitude e longitude invalidas.");
    if (!imagemLojaValida(fotoUrl) || (capaUrl && !imagemLojaValida(capaUrl))) throw new HttpError(400, ERRO_FOTOS);
    return this.lojas.criar({
      nome, descricao, endereco, cnpj,
      latitude: latitudeNum, longitude: longitudeNum,
      precoMedio: Number(precoMedio) || 0,
      categoria: categoria || "serviços gerais",
      fotoUrl, capaUrl: capaUrl || null,
      fotosAdicionais: serializarFotosAdicionais(fotosAdicionais),
      formasPagamento: serializarListaTexto(formasPagamento) || FORMAS_PAGAMENTO_PADRAO,
      politicaCancelamento: String(politicaCancelamento || "").trim() || POLITICA_PADRAO,
      ...configuracaoAgenda(corpo),
      agendaDias: serializarAgendaDias(agendaDias),
      agendaHorarios: serializarAgendaHorarios(agendaHorarios),
      statusAprovacao: "pendente",
      donoId,
      servicos: Array.isArray(servicos) && servicos.length ? { create: servicos.map(servicoDoCadastro) } : undefined,
    }, { include: { servicos: true } });
  }

  /** Atualiza com a agenda da loja travada, para não conflitar com reservas em andamento. */
  async atualizar(donoId, id, corpoRecebido) {
    if (!id) throw new HttpError(400, "ID invalido.");
    // Modera antes de travar a agenda: a consulta à moderação pode levar alguns segundos.
    const atual = await this.lojas.buscarDoDono(id, donoId);
    if (!atual) throw erro(404, "Loja não encontrada ou sem permissão.");
    const corpo = await this.fotosModeradas(corpoRecebido, atual);
    // CNPJ alterado passa pela mesma validação; loja antiga sem CNPJ continua editável.
    const cnpjNovo = corpo.cnpj !== undefined && normalizarCnpj(corpo.cnpj) !== (atual.cnpj || "")
      ? await this.cnpjDaLoja(donoId, corpo.cnpj, id) : undefined;
    return this.agenda.comAgendaBloqueada(id, async (tx) => {
      const loja = await this.lojas.buscarDoDono(id, donoId, tx);
      if (!loja) throw erro(404, "Loja não encontrada ou sem permissão.");
      const { nome, descricao, endereco, latitude, longitude, precoMedio, categoria, fotoUrl, capaUrl, agendaDias, agendaHorarios, fotosAdicionais, formasPagamento, politicaCancelamento } = corpo;
      const latitudeNum = latitude !== undefined ? Number(latitude) : loja.latitude;
      const longitudeNum = longitude !== undefined ? Number(longitude) : loja.longitude;
      const proximaFoto = fotoUrl ?? loja.fotoUrl;
      const proximaCapa = capaUrl !== undefined ? (capaUrl || null) : loja.capaUrl;
      if (!coordenadasValidas(latitudeNum, longitudeNum)) throw erro(400, "Latitude e longitude invalidas.");
      if (!imagemLojaValida(proximaFoto) || (proximaCapa && !imagemLojaValida(proximaCapa))) throw erro(400, ERRO_FOTOS);
      return this.lojas.atualizar(id, {
        nome: nome ?? loja.nome, descricao: descricao ?? loja.descricao, endereco: endereco ?? loja.endereco,
        ...(cnpjNovo ? { cnpj: cnpjNovo } : {}),
        latitude: latitudeNum, longitude: longitudeNum,
        precoMedio: precoMedio !== undefined ? Number(precoMedio) : loja.precoMedio,
        categoria: categoria ?? loja.categoria, fotoUrl: proximaFoto, capaUrl: proximaCapa,
        fotosAdicionais: fotosAdicionais !== undefined ? serializarFotosAdicionais(fotosAdicionais) : loja.fotosAdicionais,
        formasPagamento: formasPagamento !== undefined ? (serializarListaTexto(formasPagamento) || loja.formasPagamento) : loja.formasPagamento,
        politicaCancelamento: politicaCancelamento !== undefined ? (String(politicaCancelamento || "").trim() || loja.politicaCancelamento) : loja.politicaCancelamento,
        ...configuracaoAgenda(corpo, loja),
        agendaDias: agendaDias !== undefined ? serializarAgendaDias(agendaDias) : loja.agendaDias,
        agendaHorarios: agendaHorarios !== undefined ? serializarAgendaHorarios(agendaHorarios) : loja.agendaHorarios,
      }, { include: { servicos: true } }, tx);
    });
  }

  async excluir(donoId, id) {
    if (!id) throw new HttpError(400, "ID invalido.");
    const loja = await this.lojas.buscarDoDono(id, donoId);
    if (!loja) throw new HttpError(404, "Loja não encontrada ou sem permissão.");
    // Excluir apagaria o histórico de clientes (agendamentos, avaliações e denúncias).
    if (await this.agendamentos.contar({ lojaId: id }) > 0) {
      throw new HttpError(409, "Esta loja já tem agendamentos e não pode ser excluída, para não apagar o histórico dos clientes. Edite os dados ou fale com o suporte para desativá-la.");
    }
    await this.excluirLoja(id);
  }

  // --- Serviços da loja ---

  async exigirLojaDoDono(donoId, lojaId) {
    const loja = await this.lojas.buscarDoDono(lojaId, donoId);
    if (!loja) throw new HttpError(404, "Loja não encontrada.");
    return loja;
  }

  async exigirServico(lojaId, id) {
    const servico = await this.servicos.buscarDaLoja(id, lojaId);
    if (!servico) throw new HttpError(404, "Serviço não encontrado.");
    return servico;
  }

  async criarServico(donoId, lojaId, { nome, descricao, preco, duracao, inclusos, etapas, produtos, orientacoes, garantia }) {
    await this.exigirLojaDoDono(donoId, lojaId);
    if (!nome || !descricao || !duracao) throw new HttpError(400, "Preencha todos os campos do serviço.");
    duracaoCadastroValida(duracao);
    validarServico({ nome, preco, duracao });
    return this.servicos.criar({
      nome,
      descricao,
      preco: precoEmCentavos(preco) / 100,
      duracao,
      inclusos: inclusos || null,
      etapas: etapas || null,
      produtos: produtos || null,
      orientacoes: orientacoes || null,
      garantia: garantia || null,
      lojaId,
    });
  }

  async atualizarServico(donoId, lojaId, id, { nome, descricao, preco, duracao, inclusos, etapas, produtos, orientacoes, garantia }) {
    await this.exigirLojaDoDono(donoId, lojaId);
    const servico = await this.exigirServico(lojaId, id);
    // Duração alterada precisa vir no formato HH:MM; a antiga, sem mudança, continua aceita.
    if (duracao !== undefined && duracao !== servico.duracao) duracaoCadastroValida(duracao);
    validarServico({ nome: nome ?? servico.nome, preco: preco !== undefined ? preco : servico.preco, duracao: duracao ?? servico.duracao });
    // Campo opcional enviado vazio é apagado; campo não enviado mantém o valor atual.
    const opcional = (valor, atual) => valor !== undefined ? (valor || null) : atual;
    return this.servicos.atualizar(id, {
      nome: nome ?? servico.nome,
      descricao: descricao ?? servico.descricao,
      preco: preco !== undefined ? precoEmCentavos(preco) / 100 : servico.preco,
      duracao: duracao ?? servico.duracao,
      inclusos: opcional(inclusos, servico.inclusos),
      etapas: opcional(etapas, servico.etapas),
      produtos: opcional(produtos, servico.produtos),
      orientacoes: opcional(orientacoes, servico.orientacoes),
      garantia: opcional(garantia, servico.garantia),
    });
  }

  /** A loja precisa manter ao menos um serviço, e serviço com reservas não é apagado. */
  async excluirServico(donoId, lojaId, id) {
    await this.exigirLojaDoDono(donoId, lojaId);
    await this.exigirServico(lojaId, id);
    if (await this.servicos.contarDaLoja(lojaId) <= 1) throw new HttpError(400, "A loja precisa ter pelo menos 1 serviço.");
    if (await this.agendamentos.contar({ servicoId: id }) > 0) {
      throw new HttpError(400, "Este serviço possui agendamentos. Cancele ou finalize os agendamentos antes de excluir.");
    }
    await this.servicos.remover(id);
  }
}

module.exports = LojaService;
