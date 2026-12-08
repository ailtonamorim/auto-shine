/*
 * Confirmação de e-mail por código de 6 dígitos.
 * O link do e-mail só abre esta tela; a conta é confirmada ao digitar o código.
 * Ao atualizar a página, o tipo de conta fica na URL e o e-mail no sessionStorage desta aba,
 * então a tela volta preenchida e o código continua valendo.
 */
function initVerificarEmailPage() {
  const el = id => document.getElementById(id);
  const params = new URLSearchParams(window.location.search);
  const tipo = el("email-tipo");
  tipo.value = params.get("tipo") === "dono" ? "dono" : "usuario";
  const confirm = el("email-confirm-form"), request = el("email-request-form"), link = el("email-link-form");
  const emailInput = el("email-address"), codeInput = el("email-code");
  const feedback = el("email-feedback");
  const chaveEmail = () => `autoshine:verificar:${tipo.value}`;

  // Erros e confirmações aparecem no aviso padrão do sistema (popup no canto);
  // na linha da página fica só o "Processando…".
  function message(text, error = false) {
    feedback.setAttribute("role", error ? "alert" : "status");
    if (text === "Processando…") { feedback.textContent = text; return; }
    feedback.textContent = "";
    if (text && typeof notify === "function") notify(text, error ? "error" : "success");
    else feedback.textContent = text || "";
  }
  function sync() {
    el("email-login-link").href = `cadastro.html?perfil=${tipo.value === "dono" ? "empresa" : "cliente"}&mode=login`;
    el("email-reset-link").href = `reset-senha.html?tipo=${tipo.value}`;
    el("email-legacy-panel").classList.toggle("hidden", tipo.value !== "dono");
    try { emailInput.value = sessionStorage.getItem(chaveEmail()) || emailInput.value; } catch {}
    // Links antigos traziam um token na URL: ele não confirma mais nada e sai da barra de endereço.
    window.history.replaceState({}, "", `verificar-email.html?tipo=${tipo.value}`);
  }
  sync();
  tipo.addEventListener("change", sync);
  emailInput.addEventListener("input", () => {
    try { sessionStorage.setItem(chaveEmail(), emailInput.value.trim()); } catch {}
  });
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
  });
  if (emailInput.value) codeInput.focus(); else emailInput.focus();

  let pending = false;
  async function send(form, route, body, success) {
    if (pending) return;
    pending = true;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    message("Processando…");
    try {
      const res = await fetch(`/api/verificacao-email/${route}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        message(data.error || "Não foi possível concluir. Tente novamente.", true);
        if (data.code === "EMAIL_CODIGO_BLOQUEADO") { codeInput.value = ""; request.querySelector("button")?.focus(); }
        return;
      }
      message(data.mensagem);
      if (success) success();
    } catch {
      message("Não foi possível conectar. Tente novamente.", true);
    } finally { pending = false; button.disabled = false; }
  }

  confirm.addEventListener("submit", event => {
    event.preventDefault();
    const email = emailInput.value.trim();
    const codigo = codeInput.value.replace(/\D/g, "");
    if (!email) { message("Informe o e-mail usado no cadastro.", true); emailInput.focus(); return; }
    if (codigo.length !== 6) { message("Digite o código de 6 dígitos enviado para o seu e-mail.", true); codeInput.focus(); return; }
    return send(confirm, "confirmar", { email, tipo: tipo.value, codigo }, () => {
      try { sessionStorage.removeItem(chaveEmail()); } catch {}
      redirectWithNotice(el("email-login-link").href, "E-mail confirmado! Entre com sua senha. Não será necessário confirmar novamente.", "success");
    });
  });
  request.addEventListener("submit", event => {
    event.preventDefault();
    const email = emailInput.value.trim();
    if (!email) { message("Informe o e-mail usado no cadastro para receber um novo código.", true); emailInput.focus(); return; }
    return send(request, "solicitar", { email, tipo: tipo.value }, () => { codeInput.value = ""; codeInput.focus(); });
  });
  link.addEventListener("submit", event => {
    event.preventDefault();
    return send(link, "vincular", { login: el("email-login").value.trim(), senha: el("email-password").value, email: el("email-new-address").value.trim() }, () => {
      emailInput.value = el("email-new-address").value.trim();
      try { sessionStorage.setItem(chaveEmail(), emailInput.value); } catch {}
      link.reset(); el("email-legacy-panel").open = false;
    });
  });
}
if (document.body.dataset.page === "verificar-email") initVerificarEmailPage();
