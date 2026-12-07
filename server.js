// Ponto de entrada: valida o ambiente, sobe o HTTP e inicia as rotinas em segundo plano.
require("dotenv").config();
const { validarAmbiente } = require("./src/config/env");

validarAmbiente();

const { criarApp } = require("./src/app");
const { googleConfig } = require("./src/config/passport");
const { iniciarHealthWorker } = require("./src/services/health-worker");
const { iniciarExpiracao } = require("./src/services/expiracao-agendamentos");
const { iniciarNotificacoes } = require("./src/services/fila-notificacoes");
const { iniciarLimpezaAuditoria } = require("./src/services/limpeza-auditoria");

const PORT = process.env.PORT || 3000;
const app = criarApp();
let server;

async function iniciarServidor() {
  // A regra antiga de "1 reserva por horário" (garantirIndicesBanco) não é mais criada:
  // ela impedia a capacidade simultânea da agenda. A migration 20261123150000 remove o índice.
  await iniciarHealthWorker();
  server = app.listen(PORT, () => {
    const expiracao = iniciarExpiracao();
    const notificacoes = iniciarNotificacoes();
    const auditoria = iniciarLimpezaAuditoria();
    server.once("close", () => { expiracao.parar(); notificacoes.parar(); auditoria.parar(); });
    console.log(`AutoShine ativo em http://localhost:${PORT}`);
    if (!googleConfig.configurado) console.log("OAuth Google desativado: configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env");
  });
}

iniciarServidor().catch((err) => {
  console.error("Nao foi possivel iniciar o AutoShine:", err);
  process.exit(1);
});

module.exports = { app, get server() { return server; }, iniciarServidor };
