// Trilha de auditoria: dá nome às ações, identifica quem as fez e limpa dados sensíveis.

const jwt = require("jsonwebtoken");

// [método, padrão da rota, ação, entidade]. A primeira regra que casar dá o nome da ação.
// Rotas fora da lista entram com o nome genérico (método + rota), então nada deixa de ser registrado.
const ACOES = [
  // Acesso
  ["POST", /^\/api\/auth\/login$/, "Login do cliente", "Usuario"],
  ["POST", /^\/api\/auth\/signup$/, "Cadastro de cliente", "Usuario"],
  ["POST", /^\/api\/auth\/logout$/, "Saída do sistema", null],
  ["GET", /^\/auth\/logout$/, "Saída do sistema", null],
  ["GET", /^\/auth\/google\/callback$/, "Login com Google", null],
  ["POST", /^\/api\/dono\/login$/, "Login do parceiro", "Dono"],
  ["POST", /^\/api\/dono\/cadastro$/, "Cadastro de parceiro", "Dono"],
  ["POST", /^\/api\/admin\/login$/, "Login do admin", null],
  ["POST", /^\/api\/reset-senha\/solicitar$/, "Pedido de recuperação de senha", null],
  ["POST", /^\/api\/reset-senha\/confirmar$/, "Troca de senha por recuperação", null],
  ["POST", /^\/api\/verificacao-email\/solicitar$/, "Pedido de verificação de e-mail", null],
  ["POST", /^\/api\/verificacao-email\/confirmar$/, "Confirmação de e-mail", null],
  ["POST", /^\/api\/verificacao-email\/vincular$/, "Vínculo de conta Google", null],
  // Cliente
  ["PUT", /^\/api\/profile$/, "Edição do perfil", "Usuario"],
  ["POST", /^\/api\/profile\/avatar$/, "Troca da foto de perfil", "Usuario"],
  ["DELETE", /^\/api\/profile\/avatar$/, "Remoção da foto de perfil", "Usuario"],
  ["POST", /^\/api\/profile\/password$/, "Troca de senha", "Usuario"],
  ["POST", /^\/api\/profile\/address$/, "Cadastro de endereço", "EnderecoUsuario"],
  ["PUT", /^\/api\/profile\/address\/(\d+)$/, "Edição de endereço", "EnderecoUsuario"],
  ["DELETE", /^\/api\/profile\/address\/(\d+)$/, "Exclusão de endereço", "EnderecoUsuario"],
  ["POST", /^\/api\/favoritos\/(\d+)$/, "Favoritou loja", "Loja"],
  ["DELETE", /^\/api\/favoritos\/(\d+)$/, "Desfavoritou loja", "Loja"],
  ["POST", /^\/api\/agendamentos$/, "Novo agendamento", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)$/, "Edição de agendamento", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/cancelar$/, "Cancelamento pelo cliente", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/alteracoes\/lidas$/, "Leu alterações do agendamento", "Agendamento"],
  ["POST", /^\/api\/avaliacoes$/, "Nova avaliação", "Avaliacao"],
  ["POST", /^\/api\/denuncias$/, "Nova denúncia", "Denuncia"],
  // Parceiro
  ["PUT", /^\/api\/dono\/me$/, "Edição do perfil do parceiro", "Dono"],
  ["PATCH", /^\/api\/dono\/notificacoes\/(\d+)\/lida$/, "Leu notificação", "Notificacao"],
  ["POST", /^\/api\/lojas$/, "Cadastro de loja", "Loja"],
  ["PUT", /^\/api\/lojas\/(\d+)$/, "Edição de loja", "Loja"],
  ["DELETE", /^\/api\/lojas\/(\d+)$/, "Exclusão de loja", "Loja"],
  ["POST", /^\/api\/lojas\/(\d+)\/servicos$/, "Cadastro de serviço", "Loja"],
  ["PUT", /^\/api\/lojas\/\d+\/servicos\/(\d+)$/, "Edição de serviço", "ServicoLoja"],
  ["DELETE", /^\/api\/lojas\/\d+\/servicos\/(\d+)$/, "Exclusão de serviço", "ServicoLoja"],
  ["POST", /^\/api\/agendamentos\/dono\/retirada$/, "Finalizou com código de retirada", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/dono\/duracao$/, "Definiu duração do agendamento", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/dono$/, "Edição de agendamento pelo parceiro", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/dono\/cancelar$/, "Cancelamento pelo parceiro", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/status$/, "Mudança de status do agendamento", "Agendamento"],
  ["PUT", /^\/api\/agendamentos\/(\d+)\/dono\/alteracoes\/lidas$/, "Leu alterações do agendamento", "Agendamento"],
  ["DELETE", /^\/api\/agendamentos\/(\d+)$/, "Exclusão de agendamento pelo parceiro", "Agendamento"],
  ["POST", /^\/api\/denuncias\/(\d+)\/responder$/, "Defesa da denúncia", "Denuncia"],
  ["GET", /^\/api\/denuncias\/(\d+)\/anexos\/[^/]+$/, "Abriu anexo da denúncia", "Denuncia"],
  ["POST", /^\/api\/(?:uploads|moderacao)\/imagem$/, "Envio de imagem", null],
  // Admin
  ["PUT", /^\/api\/admin\/lojas\/(\d+)$/, "Admin editou loja", "Loja"],
  ["PUT", /^\/api\/admin\/lojas\/(\d+)\/bloquear$/, "Admin bloqueou loja", "Loja"],
  ["PUT", /^\/api\/admin\/lojas\/(\d+)\/desbloquear$/, "Admin desbloqueou loja", "Loja"],
  ["PUT", /^\/api\/admin\/lojas\/(\d+)\/aprovar$/, "Admin aprovou loja", "Loja"],
  ["PUT", /^\/api\/admin\/lojas\/(\d+)\/inativar$/, "Admin inativou loja", "Loja"],
  ["DELETE", /^\/api\/admin\/lojas\/(\d+)$/, "Admin excluiu loja", "Loja"],
  ["PUT", /^\/api\/admin\/usuarios\/(\d+)\/bloquear$/, "Admin bloqueou cliente", "Usuario"],
  ["PUT", /^\/api\/admin\/usuarios\/(\d+)\/desbloquear$/, "Admin desbloqueou cliente", "Usuario"],
  ["PUT", /^\/api\/admin\/usuarios\/(\d+)\/suspensao\/suspender$/, "Admin suspendeu cliente", "Usuario"],
  ["PUT", /^\/api\/admin\/usuarios\/(\d+)\/suspensao\/reativar$/, "Admin reativou cliente", "Usuario"],
  ["PUT", /^\/api\/admin\/usuarios\/(\d+)$/, "Admin editou cliente", "Usuario"],
  ["DELETE", /^\/api\/admin\/usuarios\/(\d+)$/, "Admin excluiu cliente", "Usuario"],
  ["GET", /^\/api\/admin\/usuarios\/(\d+)$/, "Admin consultou dados do cliente", "Usuario"],
  ["PUT", /^\/api\/admin\/donos\/(\d+)\/bloquear$/, "Admin bloqueou parceiro", "Dono"],
  ["PUT", /^\/api\/admin\/donos\/(\d+)\/desbloquear$/, "Admin desbloqueou parceiro", "Dono"],
  ["PUT", /^\/api\/admin\/donos\/(\d+)\/suspensao\/suspender$/, "Admin suspendeu parceiro", "Dono"],
  ["PUT", /^\/api\/admin\/donos\/(\d+)\/suspensao\/reativar$/, "Admin reativou parceiro", "Dono"],
  ["PUT", /^\/api\/admin\/donos\/(\d+)$/, "Admin editou parceiro", "Dono"],
  ["DELETE", /^\/api\/admin\/donos\/(\d+)$/, "Admin excluiu parceiro", "Dono"],
  ["GET", /^\/api\/admin\/donos\/(\d+)$/, "Admin consultou dados do parceiro", "Dono"],
  ["PUT", /^\/api\/admin\/agendamentos\/(\d+)\/status$/, "Admin mudou status do agendamento", "Agendamento"],
  ["DELETE", /^\/api\/admin\/agendamentos\/(\d+)$/, "Admin excluiu agendamento", "Agendamento"],
  ["PUT", /^\/api\/admin\/avaliacoes\/(\d+)\/bloquear$/, "Admin bloqueou avaliação", "Avaliacao"],
  ["PUT", /^\/api\/admin\/avaliacoes\/(\d+)\/desbloquear$/, "Admin desbloqueou avaliação", "Avaliacao"],
  ["PUT", /^\/api\/admin\/avaliacoes\/(\d+)$/, "Admin editou avaliação", "Avaliacao"],
  ["DELETE", /^\/api\/admin\/avaliacoes\/(\d+)$/, "Admin excluiu avaliação", "Avaliacao"],
  ["PATCH", /^\/api\/admin\/denuncias\/(\d+)$/, "Admin registrou parecer da denúncia", "Denuncia"],
  ["PATCH", /^\/api\/admin\/denuncias\/(\d+)\/status$/, "Admin mudou status da denúncia", "Denuncia"],
  ["PUT", /^\/api\/admin\/denuncias\/(\d+)\/status$/, "Admin mudou status da denúncia", "Denuncia"],
  ["DELETE", /^\/api\/admin\/denuncias\/(\d+)$/, "Admin excluiu denúncia", "Denuncia"],
  ["GET", /^\/api\/admin\/denuncias\/(\d+)\/anexos\/[^/]+$/, "Admin abriu anexo da denúncia", "Denuncia"],
];

const METODOS_DE_ESCRITA = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Ação, entidade e id do item a partir do método e da rota; null se o pedido não é auditado. */
function identificarAcao(metodo, rota) {
  // Renovação automática do cookie ao voltar para a aba: não é uma ação do usuário.
  if (metodo === "POST" && /^\/api\/auth\/sessao(-parceiro)?$/.test(rota)) return null;
  for (const [m, padrao, acao, entidade] of ACOES) {
    if (m !== metodo) continue;
    const achou = rota.match(padrao);
    if (achou) return { acao, entidade, entidadeId: achou[1] ? Number(achou[1]) : null };
  }
  // Toda escrita na API é registrada, mesmo sem nome próprio na lista.
  if (METODOS_DE_ESCRITA.has(metodo) && rota.startsWith("/api/")) {
    return { acao: `${metodo} ${rota.replace(/\/\d+(?=\/|$)/g, "/:id")}`, entidade: null, entidadeId: null };
  }
  return null;
}

// --- Limpeza de dados sensíveis (LGPD) ---

const CHAVE_SECRETA = /senha|password|token|secret|segredo|credential|codigo|code|hash|authorization|cookie/i;
const LIMITE_TEXTO = 300;

function mascararEmail(valor) {
  const [nome, dominio] = String(valor).split("@");
  if (!dominio) return "***";
  return `${nome.slice(0, 2)}***@${dominio}`;
}

function mascararDigitos(valor) {
  const d = String(valor).replace(/\D/g, "");
  if (d.length < 6) return "***";
  return `***${d.slice(-4)}`;
}

/** Cópia do corpo do pedido sem senhas, tokens nem imagens, com e-mail, CPF e telefone mascarados. */
function limparDetalhes(valor, profundidade = 0) {
  if (valor === null || valor === undefined) return valor;
  if (profundidade > 3) return "[...]";
  if (Array.isArray(valor)) {
    const itens = valor.slice(0, 10).map((v) => limparDetalhes(v, profundidade + 1));
    if (valor.length > 10) itens.push(`[+${valor.length - 10} itens]`);
    return itens;
  }
  if (typeof valor === "object") {
    const saida = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (CHAVE_SECRETA.test(chave)) { saida[chave] = "[oculto]"; continue; }
      if (v !== null && v !== undefined && v !== "") {
        if (/e-?mail/i.test(chave)) { saida[chave] = mascararEmail(v); continue; }
        if (/cpf|cnpj|telefone|phone|celular/i.test(chave)) { saida[chave] = mascararDigitos(v); continue; }
      }
      saida[chave] = limparDetalhes(v, profundidade + 1);
    }
    return saida;
  }
  if (typeof valor === "string") {
    if (valor.startsWith("data:")) return "[arquivo enviado]";
    return valor.length > LIMITE_TEXTO ? `${valor.slice(0, LIMITE_TEXTO)}…` : valor;
  }
  return valor;
}

// --- Quem fez a ação ---

const ATOR_ANONIMO = { perfil: "anonimo", atorId: null, atorNome: null };

function atorDoToken(payload) {
  if (!payload) return null;
  if (payload.role === "admin" || payload.adminRole) return { perfil: "admin", atorId: null, atorNome: "Administrador" };
  if (payload.role === "partner" || payload.donoId) return { perfil: "parceiro", atorId: payload.donoId ?? null, atorNome: payload.nome ?? null };
  if (payload.role === "client" || payload.id) return { perfil: "cliente", atorId: payload.id ?? null, atorNome: payload.nome ?? null };
  return null;
}

/** Tokens de login gravados em cookie nesta resposta (login por senha ou Google). */
function atorDosCookiesDaResposta(res) {
  const cabecalho = res.getHeader?.("set-cookie");
  const cookies = Array.isArray(cabecalho) ? cabecalho : cabecalho ? [String(cabecalho)] : [];
  for (const c of cookies) {
    const achou = c.match(/^autoshine_(?:cliente|parceiro|admin)(?:_\d+)?=([^;]+)/);
    if (!achou) continue;
    try {
      const ator = atorDoToken(jwt.decode(decodeURIComponent(achou[1])));
      if (ator) return ator;
    } catch { /* cookie que não é um token: ignora */ }
  }
  return null;
}

/**
 * Quem fez o pedido: a conta já autenticada pela rota; senão, o token devolvido no login;
 * senão, anônimo (ex.: login com senha errada, que fica registrado com o e-mail mascarado).
 */
function identificarAtor(req, res, corpoResposta) {
  if (req.admin) return { perfil: "admin", atorId: null, atorNome: "Administrador" };
  if (req.dono) return { perfil: "parceiro", atorId: req.dono.donoId ?? null, atorNome: req.dono.nome ?? null };
  if (req.usuario) return { perfil: "cliente", atorId: req.usuario.id ?? null, atorNome: req.usuario.nome ?? null };
  if (req.uploadUser) return atorDoToken(req.uploadUser) || ATOR_ANONIMO;
  if (corpoResposta?.token) {
    try {
      const ator = atorDoToken(jwt.decode(corpoResposta.token));
      if (ator) return ator;
    } catch { /* segue */ }
  }
  return atorDosCookiesDaResposta(res) || ATOR_ANONIMO;
}

module.exports = { ACOES, identificarAcao, limparDetalhes, identificarAtor, mascararEmail };
