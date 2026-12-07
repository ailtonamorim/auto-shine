const { identificarAcao, limparDetalhes, identificarAtor } = require("../utils/auditoria");

/**
 * IP de quem fez o pedido. No Render o pedido passa pela Cloudflare e por proxies internos,
 * então req.ip traz o endereço do proxy; a Cloudflare informa o IP real em cf-connecting-ip.
 */
function ipDoCliente(req) {
  const cabecalho = (nome) => String(req.headers[nome] || "").split(",")[0].trim();
  return (cabecalho("cf-connecting-ip") || cabecalho("true-client-ip") || cabecalho("x-forwarded-for") || req.ip || "").slice(0, 64) || null;
}

/**
 * Registra na trilha de auditoria cada ação feita no sistema (toda escrita na API, os logins,
 * as saídas e as consultas do admin a dados pessoais). O registro é feito depois da resposta
 * e nunca a atrasa nem a impede: se a gravação falhar, só fica um aviso no log do servidor.
 *
 * @param {object} deps
 * @param {{ registrar: Function }} deps.auditoria AuditoriaRepository
 */
function criarAuditoria({ auditoria, log = console }) {
  return (req, res, next) => {
    const rota = req.path;
    const acao = identificarAcao(req.method, rota);
    if (!acao) return next();

    // Guarda o corpo da resposta para descobrir quem entrou (login) e o motivo de uma falha.
    let corpoResposta;
    const jsonOriginal = res.json.bind(res);
    res.json = (corpo) => { corpoResposta = corpo; return jsonOriginal(corpo); };

    res.on("finish", () => {
      const sucesso = res.statusCode < 400;
      const detalhes = {};
      if (req.body && typeof req.body === "object" && Object.keys(req.body).length) detalhes.enviado = limparDetalhes(req.body);
      const arquivos = req.files ? (Array.isArray(req.files) ? req.files : Object.values(req.files).flat()) : req.file ? [req.file] : [];
      if (arquivos.length) detalhes.arquivos = arquivos.map((a) => ({ nome: a.originalname, tipo: a.mimetype, bytes: a.size }));
      if (!sucesso && corpoResposta?.error) detalhes.erro = String(corpoResposta.error).slice(0, 300);
      if (!acao.entidadeId && Number.isInteger(corpoResposta?.id)) acao.entidadeId = corpoResposta.id;

      const ator = identificarAtor(req, res, corpoResposta);
      // Login e cadastro: o item é a própria conta que entrou.
      if (!acao.entidadeId && ator.atorId && ((acao.entidade === "Usuario" && ator.perfil === "cliente") || (acao.entidade === "Dono" && ator.perfil === "parceiro"))) {
        acao.entidadeId = ator.atorId;
      }
      const registro = {
        ...ator,
        ...acao,
        metodo: req.method,
        rota: rota.slice(0, 300),
        status: res.statusCode,
        sucesso,
        ip: ipDoCliente(req),
        userAgent: String(req.headers["user-agent"] || "").slice(0, 300) || null,
        detalhes: Object.keys(detalhes).length ? detalhes : undefined,
      };
      Promise.resolve()
        .then(() => auditoria.registrar(registro))
        .catch((err) => log.warn?.("Auditoria: não foi possível gravar o registro:", err?.message || err));
    });
    return next();
  };
}

module.exports = { criarAuditoria, ipDoCliente };
