/** Moderação e gravação de imagens enviadas pelos usuários (fachada de utils/imagem). */
class ImagemService {
  constructor({ preparar, moderar, salvar }) {
    this.preparar = preparar;
    this.moderar = moderar;
    this.salvar = salvar;
  }

  /** Só modera, sem gravar: usado para avisar o usuário antes do envio. */
  moderarImagem({ imagem, nomeArquivo, escopo }) {
    return this.moderar(this.preparar({ imagem, nomeArquivo, escopo }));
  }

  salvarImagem({ imagem, nomeArquivo, escopo }) {
    return this.salvar({ imagem, nomeArquivo, escopo });
  }
}

module.exports = ImagemService;
