const nodemailer = require("nodemailer");
const emailUser = process.env.EMAIL_USER || "";
const emailPass = process.env.EMAIL_PASS || "";
// Servidor SMTP próprio (ex.: Brevo). O plano gratuito do Render bloqueia as portas
// 25, 465 e 587; o Brevo também atende na 2525, que fica liberada.
const smtpHost = process.env.SMTP_HOST || "";
const smtpPort = Number(process.env.SMTP_PORT) || 2525;
const smtpUser = process.env.SMTP_USER || "";
const smtpPass = process.env.SMTP_PASS || "";
const remetente = process.env.EMAIL_FROM || emailUser;
const nomeRemetente = String(process.env.EMAIL_FROM_NAME || "AutoShine").replace(/["<>\r\n]/g, "");
const tempos = { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 };
let emailTransporter = null;
if (smtpHost && smtpUser && smtpPass && remetente) {
  emailTransporter = nodemailer.createTransport({
    host: smtpHost, port: smtpPort, secure: smtpPort === 465, auth: { user: smtpUser, pass: smtpPass }, ...tempos,
  });
} else if (emailUser && emailPass) {
  emailTransporter = nodemailer.createTransport({ service: "gmail", auth: { user: emailUser, pass: emailPass }, ...tempos });
}
const de = () => `"${nomeRemetente}" <${remetente}>`;
function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function baseApp() {
  const base = new URL(process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`);
  if (!["https:", "http:"].includes(base.protocol) || base.username || base.password || (process.env.NODE_ENV === "production" && base.protocol !== "https:")) throw new Error("APP_URL_INVALIDA");
  return base;
}
function linkApp(pagina) {
  return new URL(pagina, baseApp().origin).href;
}
function linkConta(pagina, tipo, token, fragmento = false) {
  const url = new URL(pagina, baseApp().origin);
  url.searchParams.set("tipo", tipo);
  if (fragmento) url.hash = new URLSearchParams({ token }).toString();
  else url.searchParams.set("token", token);
  return url.href;
}
async function enviarMensagem({ para, nome, link, assunto, titulo, descricao, botao, prazo }) {
  if (!emailTransporter) throw new Error("EMAIL_NOT_CONFIGURED");
  const resultado = await emailTransporter.sendMail({
    from: de(), to: para, subject: assunto,
    text: `Olá, ${nome}!\n${descricao}\n${botao}: ${link}\nO link expira em ${prazo}. Se não solicitou, ignore este e-mail.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2>${escapeHtml(titulo)}</h2><p>Olá, <strong>${escapeHtml(nome)}</strong>!</p>
      <p>${escapeHtml(descricao)}</p><p>O link expira em <strong>${escapeHtml(prazo)}</strong>.</p>
      <a href="${escapeHtml(link)}" style="display:inline-block;margin:16px 0;padding:12px 28px;background:#2f7fff;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(botao)}</a>
      <p>Se não solicitou esta ação, ignore este e-mail.</p><p>AutoShine — LavaJá</p></div>`,
  });
  if (!resultado.accepted?.length) throw new Error("EMAIL_NOT_ACCEPTED");
}
async function enviarEmailReset({ para, nome, token, tipo }) {
  return enviarMensagem({ para, nome, link: linkConta("/reset-senha.html", tipo, token), assunto: "Recuperação de senha — AutoShine", titulo: "Redefinir sua senha", descricao: "Recebemos uma solicitação para redefinir a senha da sua conta no AutoShine.", botao: "Redefinir senha", prazo: "1 hora" });
}
/**
 * Confirmação de e-mail: o código de 6 dígitos é o que confirma a conta.
 * O botão só abre a tela onde o código é digitado (o link sozinho não confirma nada).
 */
async function enviarEmailVerificacao({ para, nome, codigo, tipo }) {
  if (!emailTransporter) throw new Error("EMAIL_NOT_CONFIGURED");
  const url = new URL("/verificar-email.html", baseApp().origin);
  url.searchParams.set("tipo", tipo);
  const link = url.href;
  const resultado = await emailTransporter.sendMail({
    from: de(), to: para, subject: `${codigo} é o seu código de confirmação — AutoShine`,
    text: `Olá, ${nome}!
Seu código de confirmação do AutoShine é: ${codigo}
Digite este código na tela de confirmação: ${link}
O código vale por 30 minutos. Se não foi você, ignore este e-mail.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2>Confirme seu e-mail</h2><p>Olá, <strong>${escapeHtml(nome)}</strong>!</p>
      <p>Digite o código abaixo na tela de confirmação para ativar sua conta. Este mesmo e-mail será usado para recuperar sua senha.</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:20px 0;padding:14px;background:#f4f6fa;border-radius:8px;text-align:center">${escapeHtml(codigo)}</p>
      <p>O código vale por <strong>30 minutos</strong>.</p>
      <a href="${escapeHtml(link)}" style="display:inline-block;margin:16px 0;padding:12px 28px;background:#2f7fff;color:#fff;border-radius:8px;text-decoration:none;font-weight:600">Abrir tela de confirmação</a>
      <p>Se não foi você, ignore este e-mail.</p><p>AutoShine — LavaJá</p></div>`,
  });
  if (!resultado.accepted?.length) throw new Error("EMAIL_NOT_ACCEPTED");
}
function emailConfigurado() {
  return Boolean(emailTransporter);
}
// Envio genérico usado pela fila de notificações de agendamento.
async function enviarEmail({ para, assunto, texto, html }) {
  if (!emailTransporter) throw new Error("EMAIL_NOT_CONFIGURED");
  const resultado = await emailTransporter.sendMail({ from: de(), to: para, subject: assunto, text: texto, html });
  if (!resultado.accepted?.length) throw new Error("EMAIL_NOT_ACCEPTED");
}
module.exports = { emailTransporter, enviarEmailReset, enviarEmailVerificacao, emailConfigurado, enviarEmail, linkApp };
