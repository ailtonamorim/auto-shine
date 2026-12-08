const express = require("express");
const prisma = require("../config/database");
const paths = require("../config/paths");
const { autenticarAdmin, setAuthCookie } = require("../middlewares/auth");
const { limitarAuth } = require("../middlewares/security");
const { gerarTokenAdmin } = require("../utils/tokens");
const { bloquearAgenda, comAgendaBloqueada } = require("../utils/agenda-transacao");
const { deletarLojaComRelacionados } = require("../utils/loja");
const { enfileirarNotificacoes } = require("../services/notificacoes");
const { sincronizarExpirados } = require("../services/expiracao-agendamentos");
const { criarRepositorios } = require("../repositories");
const RelatorioAdminRepository = require("../repositories/RelatorioAdminRepository");
const AdminAuthService = require("../services/admin/AdminAuthService");
const AdminDashboardService = require("../services/admin/AdminDashboardService");
const AdminLojaService = require("../services/admin/AdminLojaService");
const AdminContaService = require("../services/admin/AdminContaService");
const AvisosAdmin = require("../services/admin/avisos-admin");
const AdminAgendamentoService = require("../services/admin/AdminAgendamentoService");
const AdminModeracaoService = require("../services/admin/AdminModeracaoService");
const DefesaDenunciaService = require("../services/DefesaDenunciaService");
const AdminController = require("../controllers/admin/AdminController");
const AdminLojaController = require("../controllers/admin/AdminLojaController");
const AdminContaController = require("../controllers/admin/AdminContaController");
const AdminAgendamentoController = require("../controllers/admin/AdminAgendamentoController");
const AdminModeracaoController = require("../controllers/admin/AdminModeracaoController");
const AdminAuditoriaService = require("../services/admin/AdminAuditoriaService");
const AdminAuditoriaController = require("../controllers/admin/AdminAuditoriaController");
const AuditoriaRepository = require("../repositories/AuditoriaRepository");

// Comissão simulada da plataforma (relatórios do dashboard).
const comissaoPercent = process.env.PLATFORM_COMMISSION_RATE_PERCENT === undefined ? 10 : Number(process.env.PLATFORM_COMMISSION_RATE_PERCENT);
if (!Number.isFinite(comissaoPercent) || comissaoPercent < 0 || comissaoPercent > 100) {
  throw new Error("PLATFORM_COMMISSION_RATE_PERCENT deve ser um número entre 0 e 100.");
}

const repos = { ...criarRepositorios(prisma), relatorios: new RelatorioAdminRepository(prisma) };

const admin = new AdminController({
  authService: new AdminAuthService({ login: process.env.ADMIN_LOGIN, senha: process.env.ADMIN_SENHA, gerarToken: gerarTokenAdmin }),
  dashboardService: new AdminDashboardService({ relatorios: repos.relatorios, comissaoPercent }),
  cookies: { setAuthCookie },
});
// E-mail (e sininho do parceiro) a cada ação do admin sobre contas e lojas.
const avisos = new AvisosAdmin(repos);
const lojas = new AdminLojaController(new AdminLojaService({ ...repos, bloquearAgenda, avisos }));
const contas = new AdminContaController(new AdminContaService({ ...repos, excluirLoja: deletarLojaComRelacionados, avisos }));
const agendamentos = new AdminAgendamentoController(new AdminAgendamentoService({ ...repos, comAgendaBloqueada, enfileirarNotificacoes, sincronizarExpirados }));
const moderacao = new AdminModeracaoController({
  moderacaoService: new AdminModeracaoService(repos),
  defesaService: new DefesaDenunciaService({ ...repos, pastaUploads: paths.uploadsDenuncias }),
});

const auditoria = new AdminAuditoriaController(new AdminAuditoriaService({ auditoria: new AuditoriaRepository(prisma) }));

const router = express.Router();
router.post("/login", limitarAuth, admin.entrar);
router.use(autenticarAdmin);
router.get("/dashboard", admin.dashboard);

// Auditoria (somente leitura: não há rota para alterar ou apagar registros)
router.get("/auditoria", auditoria.listar);
router.get("/auditoria/acoes", auditoria.acoes);

// Lojas
router.get(["/lojas", "/stores"], lojas.listar);
router.get("/lojas-favoritadas", lojas.favoritadas);
router.get("/lojas/:id", lojas.detalhar);
router.put("/lojas/:id", lojas.atualizar);
router.put("/lojas/:id/bloquear", lojas.bloquear);
router.put("/lojas/:id/desbloquear", lojas.desbloquear);
router.put("/lojas/:id/aprovar", lojas.aprovar);
router.put("/lojas/:id/inativar", lojas.inativar);
router.delete("/lojas/:id", lojas.inativar);

// Clientes
router.put("/usuarios/:id/:acao(bloquear|desbloquear)", contas.bloqueio("usuario", "Erro ao atualizar bloqueio do usuário."));
router.put("/usuarios/:id/suspensao/:acao(suspender|reativar)", contas.suspensao("usuario"));
router.get("/usuarios", contas.listarUsuarios);
router.get("/usuarios/:id", contas.detalharUsuario);
router.put("/usuarios/:id", contas.atualizarUsuario);
router.delete("/usuarios/:id", contas.excluirUsuario);

// Parceiros
router.put("/donos/:id/:acao(bloquear|desbloquear)", contas.bloqueio("dono", "Erro ao atualizar bloqueio do parceiro."));
router.put("/donos/:id/suspensao/:acao(suspender|reativar)", contas.suspensao("dono"));
router.get("/donos", contas.listarDonos);
router.get("/donos/:id", contas.detalharDono);
router.put("/donos/:id", contas.atualizarDono);
router.delete("/donos/:id", contas.excluirDono);

// Agendamentos
router.get("/agendamentos", agendamentos.listar);
router.put("/agendamentos/:id/status", agendamentos.alterarStatus);
router.delete("/agendamentos/:id", agendamentos.excluir);

// Avaliações
router.put("/avaliacoes/:id/:acao(bloquear|desbloquear)", moderacao.bloqueioAvaliacao);
router.get("/avaliacoes", moderacao.listarAvaliacoes);
router.get("/avaliacoes/:id", moderacao.detalharAvaliacao);
router.put("/avaliacoes/:id", moderacao.atualizarAvaliacao);
router.delete("/avaliacoes/:id", moderacao.excluirAvaliacao);

// Denúncias
router.get("/denuncias", moderacao.listarDenuncias);
router.get("/denuncias/:id/anexos/:filename", moderacao.anexoDenuncia);
router.patch("/denuncias/:id", moderacao.atualizarDenuncia);
router.patch("/denuncias/:id/status", moderacao.atualizarDenuncia);
router.put("/denuncias/:id/status", moderacao.atualizarStatusLegado);
router.delete("/denuncias/:id", moderacao.excluirDenuncia);

module.exports = router;
