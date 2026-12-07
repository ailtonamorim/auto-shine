# 02 — Arquitetura

## Visão de componentes

```mermaid
flowchart LR
    Site[Site<br/>public/*.html + JS puro] -->|fetch /api| API
    App[App Expo<br/>app/] -->|HTTPS /api| API
    subgraph Servidor Node.js
      API[Express<br/>src/app.js] --> R[routes] --> C[controllers] --> S[services] --> Repo[repositories]
      W[Rotinas em segundo plano]
    end
    Repo --> DB[(PostgreSQL<br/>Prisma)]
    W --> DB
    S --> Ext[Brevo · Cloudinary · Sightengine<br/>BrasilAPI · Nominatim · Google]
```

O mesmo processo Node serve a API, as páginas HTML e os arquivos estáticos de `public/assets`. O app de celular usa a mesma API.

## Camadas

Uma requisição percorre:

```
rota (src/routes) → controller (src/controllers) → service (src/services) → repository (src/repositories) → Prisma → PostgreSQL
```

| Camada | Faz | Não faz |
| --- | --- | --- |
| `routes/` | Liga URL → middlewares → método do controller; monta as dependências de cada controller | Regra de negócio |
| `controllers/` | Lê `req`, chama o service, devolve JSON e status HTTP | Acessar o banco, decidir regra |
| `services/` | Regras de negócio; lança `HttpError(status, mensagem)` | Conhecer `req`/`res` do Express |
| `repositories/` | Consultas Prisma; única camada que fala com o banco | Validar regra |
| `utils/` | Funções puras (agenda, validações, criptografia, serialização, máscaras) | Estado |

Classes base em `src/core/`:

- `BaseController` — envolve cada ação, converte `HttpError` na resposta certa e loga erros inesperados com mensagem genérica ao usuário.
- `BaseRepository` — CRUD genérico que os repositórios herdam.
- `HttpError` — erro com status HTTP e, opcionalmente, um código (ex.: `TRANSICAO_INVALIDA`).

### Injeção de dependência

Os services recebem repositórios e serviços externos pelo construtor. As rotas montam essas peças. Assim os testes trocam o banco ou o e-mail por objetos falsos sem alterar o código de produção.

```js
// src/routes/lojas.js
const controller = new LojaController(new LojaService({
  ...criarRepositorios(prisma),
  agenda: { montarDisponibilidadeLoja, comAgendaBloqueada },
  excluirLoja: deletarLojaComRelacionados,
}));

router.get("/:id", controller.detalhar);
router.post("/", autenticarDono, controller.criar);
```

`src/repositories/index.js` (`criarRepositorios`) cria todos os repositórios sobre o mesmo Prisma Client.

## Ordem dos middlewares (`src/app.js`)

1. `aplicarHeadersSeguranca` — cabeçalhos de segurança em toda resposta.
2. `express-session` + Passport — usados só no fluxo do Google OAuth.
3. `express.json({ limit: "8mb" })`.
4. `criarAuditoria` — registra as ações reconhecidas em `RegistroAuditoria` depois que a resposta sai.
5. Rotas da API (`/api/...`), autenticação Google (`/auth/...`).
6. `routes/paginas.js` — serve as páginas HTML permitidas e `/assets`, conferindo o cookie do perfil nas páginas protegidas.
7. 404 genérico.

## Pastas

| Pasta | Conteúdo |
| --- | --- |
| `server.js` | Ponto de entrada: valida o ambiente, sobe o HTTP, inicia as rotinas |
| `src/config/` | `env.js` (validação), `database.js` (Prisma Client), `email.js`, `cloudinary.js`, `passport.js`, `paths.js` |
| `src/middlewares/` | `auth.js` (JWT e cookies), `security.js` (cabeçalhos e limitadores), `auditoria.js`, `upload-anexos.js` |
| `src/controllers/admin`, `src/services/admin` | Tudo do painel administrativo |
| `prisma/` | `schema.prisma`, migrations, `seed.js` e scripts de demonstração |
| `scripts/` | `check.js` (verificação de sintaxe), `database-admin.js`, migração de dados sensíveis, índices, upload de fotos |
| `tests/` | Testes `node --test` |
| `public/` | Páginas e assets do site |
| `app/` | App Expo do cliente |

## Rotinas em segundo plano

Iniciadas em `server.js`, no mesmo processo do servidor:

| Rotina | Arquivo | Frequência | O que faz |
| --- | --- | --- | --- |
| Saúde das lojas | `services/health-worker.js` | Ao iniciar e todo dia às 02:00 | Recalcula `healthStatus` e `healthReasons` das lojas aprovadas |
| Expiração | `services/expiracao-agendamentos.js` | A cada 30 s | Expira pedidos pendentes cujo horário já chegou e enfileira os avisos |
| Fila de e-mails | `services/fila-notificacoes.js` | A cada 15 s (`NOTIFICACOES_INTERVALO_MS`) | Envia os e-mails de `notificacao_fila` com novas tentativas |
| Limpeza da auditoria | `services/limpeza-auditoria.js` | Ao iniciar e a cada 24 h | Apaga registros de auditoria mais antigos que `AUDITORIA_DIAS` (180) |

Várias instâncias podem rodar juntas: a fila reserva cada linha para um worker (`worker_id`, `processando_ate`) antes de enviar, e a expiração só altera um agendamento que ainda esteja pendente.

## Concorrência na agenda

Criar, reagendar e alterar agendamentos roda dentro de uma transação que trava a linha da loja (`SELECT ... FOR UPDATE` em `utils/agenda-transacao.js`). Assim dois clientes não pegam a última vaga do mesmo horário. Cada agendamento tem um número de `revisao`: uma alteração enviada com revisão antiga é recusada, evitando que uma edição sobrescreva outra feita ao mesmo tempo.

## Transactional outbox

Os e-mails de agendamento não são enviados dentro da requisição. A alteração, o histórico (`AlteracaoAgendamento`) e a linha da fila (`notificacao_fila`) são gravados na mesma transação; a rotina da fila envia depois. Detalhes em [07 — Configuração, deploy e operação](07-configuracao-e-deploy.md#fila-de-e-mails).
