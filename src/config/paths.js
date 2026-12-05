const path = require("path");

/** Caminhos do projeto num só lugar, para as camadas não dependerem de "../../". */
const raiz = path.join(__dirname, "..", "..");
const publico = path.join(raiz, "public");

module.exports = {
  raiz,
  publico,
  assets: path.join(publico, "assets"),
  uploadsImagens: path.join(publico, "assets", "uploads"),
  uploadsDenuncias: path.join(raiz, "uploads", "denuncias"),
};
