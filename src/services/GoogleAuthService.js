const ContaAcesso = require("./ContaAcesso");
const { redirecionamentoSeguro } = require("../utils/validators");

/**
 * Login com Google de clientes e parceiros.
 * Decide para onde o navegador volta em cada resultado; o controller só redireciona.
 */
class GoogleAuthService {
  constructor({ obterContaGoogle, gerarTokenUsuario, gerarTokenDono, configurado }) {
    this.obterContaGoogle = obterContaGoogle;
    this.gerarTokenUsuario = gerarTokenUsuario;
    this.gerarTokenDono = gerarTokenDono;
    this.configurado = configurado;
  }

  destinoInicial(parceiro) {
    return parceiro ? "/cadastro-dono.html" : "/cadastro.html?mode=login";
  }

  destinoNaoConfigurado(parceiro) {
    const destino = this.destinoInicial(parceiro);
    return `${destino}${destino.includes("?") ? "&" : "?"}auth=google_not_configured`;
  }

  destinoFalha(parceiro) {
    return parceiro ? "/cadastro-dono.html?auth=google_failed" : "/cadastro.html?mode=login&auth=google_failed";
  }

  retornoSeguro(valor) {
    return redirecionamentoSeguro(valor, "/index.html");
  }

  /**
   * Cria ou vincula a conta e devolve { destino, token } (token ausente quando o acesso é negado).
   * O cliente volta para cadastro.html, que guarda o token no navegador.
   */
  async concluir(perfilGoogle, { parceiro, returnTo }) {
    const next = encodeURIComponent(returnTo);
    if (parceiro) {
      const dono = await this.obterContaGoogle(perfilGoogle, "dono");
      if (ContaAcesso.bloqueadaOuSuspensa(dono)) return { destino: "/cadastro-dono.html?auth=blocked" };
      const token = this.gerarTokenDono(dono);
      return { token, destino: `/cadastro-dono.html?auth=dono_google_success&token=${token}&next=${next}` };
    }
    const usuario = await this.obterContaGoogle(perfilGoogle, "usuario");
    if (ContaAcesso.bloqueadaOuSuspensa(usuario)) return { destino: "/cadastro.html?mode=login&auth=blocked" };
    const token = this.gerarTokenUsuario(usuario);
    const name = encodeURIComponent(usuario.nome);
    const email = encodeURIComponent(usuario.email);
    return { token, destino: `/cadastro.html?mode=login&auth=success&provider=google&token=${encodeURIComponent(token)}&name=${name}&email=${email}&next=${next}` };
  }
}

module.exports = GoogleAuthService;
