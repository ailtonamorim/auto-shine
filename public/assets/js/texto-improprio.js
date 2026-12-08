/*
 * Bloqueio de palavras obscenas e ofensivas nos textos digitados pelos usuários.
 * Arquivo único usado pelo servidor (require) e pelo navegador (window.AutoShineTexto),
 * para as duas pontas seguirem a mesma lista.
 *
 * Como funciona:
 * - O texto é normalizado: minúsculas, sem acentos, troca de "leet" (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s)
 *   e letras repetidas reduzidas ("porrrra" → "porra").
 * - A comparação é por palavra inteira, para não bloquear palavras comuns que contêm
 *   o trecho (ex.: "computador", "disputa", "escuta").
 * - Termos com sentido comum (veado, piranha, pinto, pau, rola, macaco...) ficam fora da lista.
 */
(function (raiz, fabrica) {
  const modulo = fabrica();
  if (typeof module === "object" && module.exports) module.exports = modulo;
  else raiz.AutoShineTexto = modulo;
})(typeof self !== "undefined" ? self : this, function () {
  // Palavras inteiras (já normalizadas, sem acento).
  const PALAVRAS = [
    "porra", "porras", "caralho", "caralhos", "krl", "crl", "buceta", "bucetas", "boceta", "bocetas",
    "puta", "putas", "puto", "putos", "putaria", "putarias", "putinha", "fdp", "pqp", "vsf", "tnc", "vtnc", "vtmnc",
    "foder", "foda", "fodase", "fodas", "fodido", "fodida", "fodidos", "fodidas", "fodeu", "fode", "fodam",
    "merda", "merdas", "bosta", "bostas", "cu", "cuzao", "cuzoes", "cuzona", "arrombado", "arrombada", "arrombados", "arrombadas",
    "viado", "viados", "viadinho", "bicha", "bichona", "sapatao", "traveco", "corno", "cornos", "cornudo",
    "babaca", "babacas", "otario", "otaria", "otarios", "otarias", "vagabundo", "vagabunda", "vagabundos", "vagabundas",
    "vadia", "vadias", "desgracado", "desgracada", "desgracados", "escroto", "escrota", "escrotos", "imbecil", "imbecis",
    "retardado", "retardada", "retardados", "punheta", "punheteiro", "siririca", "xoxota", "xereca", "piroca", "pirocas",
    "cacete", "caceta", "broxa", "crioulo", "crioula",
    "fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch", "bitches", "asshole", "cunt", "nigger", "nigga", "faggot", "whore", "slut",
  ];
  // Expressões de mais de uma palavra.
  const EXPRESSOES = ["filho da puta", "filha da puta", "vai se foder", "vai tomar no cu", "tomar no cu", "puta que pariu", "vai a merda", "vai pra merda", "pau no cu"];

  const BLOQUEADAS = new Set(PALAVRAS);
  const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s" };

  function normalizar(texto) {
    return String(texto || "")
      .toLowerCase()
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[013457@$]/g, (c) => LEET[c])
      .replace(/[^a-z\s]/g, " ")
      .replace(/([a-z])\1{2,}/g, "$1$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Também testa a versão com letras dobradas reduzidas a uma ("caralhho" → "caralho").
  function variantes(palavra) {
    const simples = palavra.replace(/([a-z])\1+/g, "$1");
    return simples === palavra ? [palavra] : [palavra, simples];
  }

  /** Devolve a primeira palavra imprópria encontrada no texto, ou null. */
  function palavraImpropria(texto) {
    const normal = normalizar(texto);
    if (!normal) return null;
    const comEspacos = ` ${normal} `;
    for (const expressao of EXPRESSOES) if (comEspacos.includes(` ${expressao} `)) return expressao;
    for (const palavra of normal.split(" ")) {
      if (variantes(palavra).some((v) => BLOQUEADAS.has(v))) return palavra;
    }
    return null;
  }

  function contemTextoImproprio(texto) {
    return palavraImpropria(texto) !== null;
  }

  const MENSAGEM = "O texto contém palavras impróprias. Revise e tente de novo.";

  return { normalizar, palavraImpropria, contemTextoImproprio, MENSAGEM };
});
