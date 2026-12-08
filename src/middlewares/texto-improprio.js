const { palavraImpropria, MENSAGEM } = require("../../public/assets/js/texto-improprio");

/**
 * Recusa (400) qualquer texto com palavras obscenas ou ofensivas nos dados enviados por
 * clientes e parceiros: nome, avaliação, denúncia, descrição de loja e serviço, observações etc.
 * Vale para todas as rotas da API que recebem JSON, exceto as do admin (que modera o conteúdo).
 *
 * Campos que não são texto livre ficam de fora: senha, e-mail, login, documentos, links,
 * imagens e anexos (base64), datas, códigos e coordenadas.
 */
const CAMPOS_IGNORADOS = /senha|password|token|email|login|cpf|cnpj|telefone|celular|cep|url|foto|capa|imagem|image|avatar|anexo|arquivo|base64|data|hora|codigo|latitude|longitude|lat$|lng$|servicoEsperado/i;
const METODOS = new Set(["POST", "PUT", "PATCH"]);
const LIMITE_PROFUNDIDADE = 5;

function campoImproprio(valor, caminho = "", profundidade = 0) {
  if (profundidade > LIMITE_PROFUNDIDADE || valor === null || valor === undefined) return null;
  if (typeof valor === "string") {
    // Base64 e textos enormes não são digitados por pessoas.
    if (valor.length > 5000 || valor.startsWith("data:")) return null;
    return palavraImpropria(valor) ? caminho || "texto" : null;
  }
  if (Array.isArray(valor)) {
    for (const [i, item] of valor.entries()) {
      const achado = campoImproprio(item, `${caminho}[${i}]`, profundidade + 1);
      if (achado) return achado;
    }
    return null;
  }
  if (typeof valor === "object") {
    for (const [chave, item] of Object.entries(valor)) {
      if (CAMPOS_IGNORADOS.test(chave)) continue;
      const achado = campoImproprio(item, caminho ? `${caminho}.${chave}` : chave, profundidade + 1);
      if (achado) return achado;
    }
  }
  return null;
}

function bloquearTextoImproprio(req, res, next) {
  if (!METODOS.has(req.method) || !req.path.startsWith("/api/") || req.path.startsWith("/api/admin")) return next();
  const campo = campoImproprio(req.body);
  if (!campo) return next();
  return res.status(400).json({ error: MENSAGEM, campo });
}

module.exports = { bloquearTextoImproprio, campoImproprio };
