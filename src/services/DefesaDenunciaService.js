const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const HttpError = require("../core/HttpError");
const { exigirArquivoImagemPermitido } = require("../utils/imagem");

const ASSINATURA_PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const anexoSelect = { anexosResposta: true };

/** Extensão segura conferindo o conteúdo real do arquivo, não só o tipo declarado. */
function extensaoDoArquivo(file) {
  const buffer = file.buffer;
  if (file.mimetype === "image/png" && buffer.subarray(0, 8).equals(ASSINATURA_PNG)) return ".png";
  if (file.mimetype === "image/jpeg" && buffer.length > 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ".jpg";
  if (file.mimetype === "application/pdf" && buffer.subarray(0, 5).toString("ascii") === "%PDF-") return ".pdf";
  return null;
}

/** Lista de anexos gravada na denúncia (JSON); valor inválido vira lista vazia. */
function anexosDa(denuncia) {
  let anexos = [];
  try { anexos = JSON.parse(denuncia.anexosResposta || "[]"); } catch {}
  return Array.isArray(anexos) ? anexos : [];
}

/** Defesa do parceiro contra uma denúncia, com anexos em disco. */
class DefesaDenunciaService {
  constructor({ denuncias, notificacoes, pastaUploads, moderarAnexo = exigirArquivoImagemPermitido }) {
    this.moderarAnexo = moderarAnexo;
    this.denuncias = denuncias;
    this.notificacoes = notificacoes;
    this.pastaUploads = pastaUploads;
  }

  async responder(donoId, id, respostaLoja, arquivos = []) {
    if (!Number.isInteger(id) || id < 1) throw new HttpError(400, "ID de denúncia inválido.");
    if (respostaLoja.length < 20) throw new HttpError(400, "Escreva uma defesa com pelo menos 20 caracteres.");
    if (respostaLoja.length > 5000) throw new HttpError(400, "A defesa deve ter no máximo 5.000 caracteres.");

    const denuncia = await this.denuncias.buscarDeLojaDoDono(id, donoId, { id: true, status: true, lojaId: true });
    if (!denuncia) throw new HttpError(404, "Denúncia não encontrada para as lojas deste parceiro.");
    if (["procedente", "rejeitada"].includes(String(denuncia.status).toLowerCase())) {
      throw new HttpError(409, "Esta denúncia já foi concluída e não aceita novas respostas.");
    }

    const extensoes = arquivos.map(extensaoDoArquivo);
    if (extensoes.some((extensao) => !extensao)) throw new HttpError(400, "Um dos arquivos não corresponde a PNG, JPG ou PDF válido.");
    // Anexos de imagem passam pela moderação de conteúdo antes de serem gravados.
    for (const [index, file] of arquivos.entries()) {
      if (extensoes[index] !== ".pdf") await this.moderarAnexo(file);
    }

    const gravados = [];
    try {
      const anexos = [];
      for (const [index, file] of arquivos.entries()) {
        await fs.mkdir(this.pastaUploads, { recursive: true });
        const filename = `${crypto.randomUUID()}${extensoes[index]}`;
        await fs.writeFile(path.join(this.pastaUploads, filename), file.buffer, { flag: "wx" });
        anexos.push(filename);
        gravados.push(path.join(this.pastaUploads, filename));
      }

      return await this.denuncias.transacao(async (tx) => {
        const atualizada = await this.denuncias.atualizar(id, {
          respostaLoja,
          anexosResposta: JSON.stringify(anexos),
          dataResposta: new Date(),
          status: "contestada",
        }, {}, tx);
        await this.notificacoes.notificarLoja({
          lojaId: denuncia.lojaId,
          titulo: "Defesa enviada",
          mensagem: "Sua contestação foi protocolada e encaminhada para análise da equipe.",
          tipo: "DEFESA_ENVIADA",
          referenciaId: denuncia.id,
        }, tx);
        return atualizada;
      });
    } catch (err) {
      // Sem defesa gravada, os arquivos enviados não podem ficar órfãos no disco.
      await Promise.all(gravados.map((arquivo) => fs.unlink(arquivo).catch(() => {})));
      throw err;
    }
  }

  /** Caminho do anexo, se ele pertencer à denúncia (do parceiro, quando donoId é informado). */
  async caminhoAnexo(id, filename, nomeOriginal, donoId) {
    if (!Number.isInteger(id) || id < 1 || filename !== nomeOriginal) throw new HttpError(400, "Anexo inválido.");
    const denuncia = donoId === undefined
      ? await this.denuncias.buscarPorId(id, { select: anexoSelect })
      : await this.denuncias.buscarDeLojaDoDono(id, donoId, anexoSelect);
    if (!denuncia) throw new HttpError(404, "Denúncia não encontrada.");
    if (!anexosDa(denuncia).includes(filename)) throw new HttpError(404, "Anexo não encontrado.");
    return path.join(this.pastaUploads, filename);
  }
}

module.exports = DefesaDenunciaService;
