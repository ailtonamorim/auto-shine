const multer = require("multer");

const TAMANHO_MAXIMO = 5 * 1024 * 1024;
const TIPOS_PERMITIDOS = new Set(["image/png", "image/jpeg", "application/pdf"]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: TAMANHO_MAXIMO, files: 4 },
  fileFilter: (_req, file, callback) => {
    if (!TIPOS_PERMITIDOS.has(file.mimetype)) return callback(new Error("Anexe apenas imagens PNG/JPG ou arquivos PDF."));
    callback(null, true);
  },
});

/** Recebe até 4 anexos (campo "anexos") em memória e traduz os erros do multer. */
function receberAnexos(req, res, next) {
  upload.array("anexos", 4)(req, res, (err) => {
    if (!err) return next();
    const message = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
      ? "Cada anexo pode ter no máximo 5 MB."
      : err instanceof multer.MulterError && err.code === "LIMIT_FILE_COUNT"
        ? "Anexe no máximo 4 arquivos."
        : err.message || "Não foi possível receber os anexos.";
    res.status(400).json({ error: message });
  });
}

module.exports = { receberAnexos };
