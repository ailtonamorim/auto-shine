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
    const destino = redirecionamentoSeguro(valor, "/servicos.html");
    // Cliente que entra pela página inicial ou de login vai para Serviços.
    return ["/", "/index.html", "/login.html", "/cadastro.html"].includes(destino.split("?")[0]) ? "/servicos.html" : destino;
  }

  /**
   * Cria ou vincula a conta e devolve { destino, token } (token ausente quando o acesso é negado).
   * Parceiro: "Entrar com Google" só entra em conta que já existe; "Cadastrar com Google"
   * cria a conta (CNPJ opcional; cada loja informa o seu). Um e-mail pertence a um só perfil.
   * O cliente volta para cadastro.html, que guarda o token no navegador.
   */
  async concluir(perfilGoogle, { parceiro, returnTo, modo = "login", cnpj = null }) {
    const next = encodeURIComponent(returnTo);
    if (parceiro) {
      let dono;
      try {
        dono = await this.obterContaGoogle(perfilGoogle, "dono", { criar: modo === "cadastro", cnpj });
      } catch (err) {
        const codigo = CODIGOS_PARCEIRO[err.codigoGoogle];
        if (codigo) return { destino: `/cadastro-dono.html?auth=${codigo}` };
        throw err;
      }
      if (ContaAcesso.bloqueadaOuSuspensa(dono)) return { destino: "/cadastro-dono.html?auth=blocked" };
      const token = this.gerarTokenDono(dono);
      return { token, destino: `/cadastro-dono.html?auth=dono_google_success&token=${token}&next=${next}` };
    }
    let usuario;
    try {
      usuario = await this.obterContaGoogle(perfilGoogle, "usuario");
    } catch (err) {
      if (err.codigoGoogle === "EMAIL_DE_PARCEIRO") return { destino: "/cadastro.html?mode=login&auth=google_email_parceiro" };
      throw err;
    }
    if (ContaAcesso.bloqueadaOuSuspensa(usuario)) return { destino: "/cadastro.html?mode=login&auth=blocked" };
    const token = this.gerarTokenUsuario(usuario);
    const name = encodeURIComponent(usuario.nome);
    const email = encodeURIComponent(usuario.email);
    return { token, destino: `/cadastro.html?mode=login&auth=success&provider=google&token=${encodeURIComponent(token)}&name=${name}&email=${email}&next=${next}` };
  }
}

/** Código do erro do login Google do parceiro → valor de ?auth= que a tela explica. */
const CODIGOS_PARCEIRO = {
  SEM_CONTA: "google_sem_conta",
  EMAIL_DE_CLIENTE: "google_email_cliente",
  CNPJ_INVALIDO: "google_cnpj",
  CNPJ_EM_USO: "google_cnpj_em_uso",
};

module.exports = GoogleAuthService;
