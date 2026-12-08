const { coordenadasValidas } = require("./validators");

const geocodingUserAgent = process.env.GEOCODING_USER_AGENT || "AutoShine Marketplace/1.0";
const serproCpfApiUrl = process.env.SERPRO_CPF_API_URL || "";
const serproCpfBearerToken = process.env.SERPRO_CPF_BEARER_TOKEN || "";
const serproCpfConsumerKey = process.env.SERPRO_CPF_CONSUMER_KEY || "";
const serproCpfConsumerSecret = process.env.SERPRO_CPF_CONSUMER_SECRET || "";
const serproCpfTokenUrl = process.env.SERPRO_CPF_TOKEN_URL || "https://gateway.apiserpro.serpro.gov.br/token";

let serproCpfTokenCache = { token: "", expiresAt: 0 };

async function obterSerproCpfBearerToken() {
  if (serproCpfBearerToken) return serproCpfBearerToken;
  if (!serproCpfConsumerKey || !serproCpfConsumerSecret) return "";
  if (serproCpfTokenCache.token && serproCpfTokenCache.expiresAt > Date.now() + 60000) {
    return serproCpfTokenCache.token;
  }
  const credenciais = Buffer.from(`${serproCpfConsumerKey}:${serproCpfConsumerSecret}`).toString("base64");
  const resposta = await fetch(serproCpfTokenUrl, {
    method: "POST",
    headers: { Authorization: `Basic ${credenciais}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!resposta.ok) throw new Error(`SERPRO token respondeu ${resposta.status}`);
  const dados = await resposta.json();
  const token = dados.access_token || dados.token;
  if (!token) throw new Error("SERPRO não retornou access_token");
  serproCpfTokenCache = { token, expiresAt: Date.now() + (Number(dados.expires_in) || 3600) * 1000 };
  return token;
}

async function consultarCpfSerpro(cpf) {
  const token = await obterSerproCpfBearerToken();
  if (!serproCpfApiUrl || !token) return null;
  const url = serproCpfApiUrl.includes("{cpf}")
    ? serproCpfApiUrl.replace("{cpf}", cpf)
    : `${serproCpfApiUrl.replace(/\/$/, "")}/${cpf}`;
  const resposta = await fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
  if (resposta.status === 404) return { valido: false, origem: "serpro", mensagem: "CPF não encontrado na base oficial." };
  if (!resposta.ok) throw new Error(`SERPRO respondeu ${resposta.status}`);
  const dados = await resposta.json();
  const situacao = String(dados.situacao?.descricao || dados.situacao || dados.situacaoCadastral || dados.status || "").toLowerCase();
  const valido = !situacao || situacao.includes("regular") || situacao.includes("ativo");
  return {
    valido, origem: "serpro",
    mensagem: valido ? "CPF validado na base oficial." : "CPF encontrado, mas com situação cadastral irregular.",
    dados: { situacao: dados.situacao?.descricao || dados.situacao || dados.situacaoCadastral || dados.status || null },
  };
}

async function consultarCnpjBrasilApi(cnpj) {
  // Sem User-Agent a BrasilAPI responde 403 (o fetch do Node não envia um identificador próprio).
  const resposta = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
    headers: { "User-Agent": geocodingUserAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (resposta.status === 404) return { valido: false, origem: "brasilapi", mensagem: "CNPJ não encontrado na Receita Federal." };
  if (!resposta.ok) throw new Error(`BrasilAPI respondeu ${resposta.status}`);
  const dados = await resposta.json();
  return {
    valido: true, origem: "brasilapi", mensagem: "CNPJ validado na base da Receita Federal.",
    dados: { razaoSocial: dados.razao_social || null, nomeFantasia: dados.nome_fantasia || null, situacao: dados.descricao_situacao_cadastral || dados.situacao_cadastral || null },
  };
}

// ── Photon (komoot): mesmos dados do OpenStreetMap. Reserva quando o Nominatim recusa
// (ele bloqueia muitos servidores de nuvem, como o do Render).
const UF_POR_ESTADO = {
  "acre": "AC", "alagoas": "AL", "amapá": "AP", "amazonas": "AM", "bahia": "BA", "ceará": "CE", "distrito federal": "DF",
  "espírito santo": "ES", "goiás": "GO", "maranhão": "MA", "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG",
  "pará": "PA", "paraíba": "PB", "paraná": "PR", "pernambuco": "PE", "piauí": "PI", "rio de janeiro": "RJ", "rio grande do norte": "RN",
  "rio grande do sul": "RS", "rondônia": "RO", "roraima": "RR", "santa catarina": "SC", "são paulo": "SP", "sergipe": "SE", "tocantins": "TO",
};
const ufDoEstado = (estado) => UF_POR_ESTADO[String(estado || "").trim().toLowerCase()] || "";

function textoPhoton(p) {
  const rua = [p.street || p.name, p.housenumber].filter(Boolean).join(", ");
  return [rua, p.district || p.locality, [p.city, ufDoEstado(p.state) || p.state].filter(Boolean).join(" - "), p.postcode].filter(Boolean).join(", ");
}

async function consultarPhoton(caminho, parametros) {
  const url = new URL(`https://photon.komoot.io/${caminho}`);
  Object.entries(parametros).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  const resposta = await fetch(url, { headers: { "User-Agent": geocodingUserAgent }, signal: AbortSignal.timeout(6000) });
  if (!resposta.ok) throw new Error(`Photon respondeu ${resposta.status}`);
  return (await resposta.json()).features || [];
}

async function geocodificarPhoton(endereco) {
  // bbox: só o Brasil.
  const itens = await consultarPhoton("api/", { q: endereco, limit: 5, bbox: "-74,-34,-34,6" });
  return itens
    .map((f) => ({ endereco: textoPhoton(f.properties || {}) || endereco, latitude: Number(f.geometry?.coordinates?.[1]), longitude: Number(f.geometry?.coordinates?.[0]), importancia: 0 }))
    .filter((item) => coordenadasValidas(item.latitude, item.longitude));
}

async function reversoPhoton(latitude, longitude) {
  const [f] = await consultarPhoton("reverse", { lat: latitude, lon: longitude });
  const p = f?.properties || {};
  return {
    endereco: textoPhoton(p), latitude, longitude,
    partes: {
      cep: String(p.postcode || "").replace(/\D/g, "").slice(0, 8), rua: p.street || "", numero: p.housenumber || "",
      bairro: p.district || p.locality || "", cidade: p.city || "", uf: ufDoEstado(p.state),
    },
  };
}

// Respostas recentes ficam em memória: o mesmo endereço (ou ponto) não é consultado de novo.
const CACHE_GEO_MS = 24 * 60 * 60 * 1000;
const CACHE_GEO_MAX = 500;
const cacheGeo = new Map();
function lerCacheGeo(chave) {
  const item = cacheGeo.get(chave);
  if (!item || Date.now() - item.em > CACHE_GEO_MS) { cacheGeo.delete(chave); return undefined; }
  return item.valor;
}
function gravarCacheGeo(chave, valor) {
  if (cacheGeo.size >= CACHE_GEO_MAX) cacheGeo.delete(cacheGeo.keys().next().value);
  cacheGeo.set(chave, { valor, em: Date.now() });
}

const temResultado = (r) => r && (!Array.isArray(r) || r.length > 0);
// O Nominatim costuma recusar servidores de nuvem (como o do Render). Depois de uma recusa,
// ele fica de fora por 10 minutos e a consulta vai direto ao Photon.
let nominatimFalhouEm = 0;
const PAUSA_NOMINATIM_MS = 10 * 60 * 1000;

/**
 * Consulta Nominatim e Photon ao mesmo tempo e usa a primeira resposta com resultado
 * (antes era um depois do outro: uma recusa do Nominatim custava até 8 s de espera).
 */
async function comReserva(principal, reserva, nome, chave) {
  const doCache = chave ? lerCacheGeo(chave) : undefined;
  if (doCache !== undefined) return doCache;
  const usarNominatim = Date.now() - nominatimFalhouEm > PAUSA_NOMINATIM_MS;
  const tentativas = [];
  if (usarNominatim) {
    tentativas.push(principal().then((r) => { if (!temResultado(r)) throw new Error("sem resultado"); return r; }, (err) => {
      // Só uma falha de verdade (recusa, erro, tempo esgotado) tira o Nominatim por um tempo.
      nominatimFalhouEm = Date.now();
      console.warn(`Aviso: ${nome} pelo Nominatim falhou (${err.message}); usando o Photon.`);
      throw err;
    }));
  }
  const photon = reserva();
  tentativas.push(photon.then((r) => { if (!temResultado(r)) throw new Error("sem resultado"); return r; }));
  let resultado;
  try {
    resultado = await Promise.any(tentativas);
  } catch {
    // Nenhum serviço achou: devolve a resposta vazia do Photon (ou repassa o erro dele).
    resultado = await photon;
  }
  if (chave && temResultado(resultado)) gravarCacheGeo(chave, resultado);
  return resultado;
}

async function consultarGeocodingNominatim(endereco) {
  const chave = `g:${String(endereco).trim().toLowerCase()}`;
  return comReserva(() => geocodificarSoNominatim(endereco), () => geocodificarPhoton(endereco), "geocodificação", chave);
}

async function consultarReverseGeocodingNominatim(latitude, longitude) {
  // ~11 m de precisão na chave: cliques quase no mesmo ponto reaproveitam a resposta.
  const chave = `r:${Number(latitude).toFixed(4)},${Number(longitude).toFixed(4)}`;
  return comReserva(() => reversoSoNominatim(latitude, longitude), () => reversoPhoton(latitude, longitude), "endereço por coordenadas", chave);
}

async function geocodificarSoNominatim(endereco) {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "5");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("q", endereco);
  const resposta = await fetch(url, { headers: { "User-Agent": geocodingUserAgent, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6" }, signal: AbortSignal.timeout(5000) });
  if (!resposta.ok) throw new Error(`Nominatim respondeu ${resposta.status}`);
  const dados = await resposta.json();
  return dados
    .map((item) => ({ endereco: item.display_name || endereco, latitude: Number(item.lat), longitude: Number(item.lon), importancia: Number(item.importance || 0) }))
    .filter((item) => coordenadasValidas(item.latitude, item.longitude));
}

async function reversoSoNominatim(latitude, longitude) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  const resposta = await fetch(url, { headers: { "User-Agent": geocodingUserAgent, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6" }, signal: AbortSignal.timeout(5000) });
  if (!resposta.ok) throw new Error(`Nominatim respondeu ${resposta.status}`);
  const dados = await resposta.json();
  const a = dados.address || {};
  const uf = String(a["ISO3166-2-lvl4"] || "").replace(/^BR-/, "");
  return {
    endereco: dados.display_name || "", latitude, longitude,
    // Partes do endereço para preencher os campos do formulário do parceiro.
    partes: {
      cep: String(a.postcode || "").replace(/\D/g, "").slice(0, 8),
      rua: a.road || a.pedestrian || a.residential || "",
      numero: a.house_number || "",
      bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || "",
      cidade: a.city || a.town || a.village || a.municipality || "",
      uf: /^[A-Z]{2}$/.test(uf) ? uf : "",
    },
  };
}

/** CEP pela BrasilAPI (rua, bairro, cidade, UF e, quando houver, coordenadas). */
async function consultarCep(cep) {
  const resposta = await fetch(`https://brasilapi.com.br/api/cep/v2/${cep}`, {
    headers: { "User-Agent": geocodingUserAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error(`BrasilAPI respondeu ${resposta.status}`);
  const d = await resposta.json();
  const coordenadas = d.location?.coordinates || {};
  const latitude = Number(coordenadas.latitude), longitude = Number(coordenadas.longitude);
  return {
    cep: String(d.cep || cep).replace(/\D/g, ""), rua: d.street || "", bairro: d.neighborhood || "",
    cidade: d.city || "", uf: d.state || "",
    ...(coordenadasValidas(latitude, longitude) ? { latitude, longitude } : {}),
  };
}

module.exports = { consultarCpfSerpro, consultarCnpjBrasilApi, consultarGeocodingNominatim, consultarReverseGeocodingNominatim, consultarCep };
