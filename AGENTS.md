# Regras para agentes (economia de tokens)

- Nunca leia `public/assets/js/app.js` inteiro (~7.700 linhas). Busque o nome da função com grep e leia só o trecho (offset/limit).
- Não abra `graphify-out/graph.json` nem `graphify-out/graph.html`. Para o mapa do projeto, use `graphify-out/GRAPH_REPORT.md`.
- Não leia `node_modules/`, `package-lock.json`, `app/package-lock.json` nem `prisma/migrations/`. O modelo atual está em `prisma/schema.prisma`.
- Rode só o teste da área mexida, não o `npm test` completo:
  `npm run test:senha`, `test:agenda`, `test:agendamentos`, `test:email`, `test:fluxo-email`, `test:expiracao`, `test:regras`, `test:notificacoes`, `test:popups`, `test:sessao`, `test:reinicio`, `test:moderacao`, `test:auditoria`, `test:texto`, `test:checklist`.
  O `npm test` completo fica para antes de um commit grande.
- Prefira grep a ler arquivos inteiros; leia só o que a tarefa pede.
- Arquitetura: `src/routes` → `controllers` → `services` → `repositories` (Express + Prisma). Front em `public/` (JS puro), app mobile em `app/` (Expo).

## Modelos e subagentes (Claude Code)

- O projeto usa `opusplan` (`.claude/settings.json`): Opus no modo de plano, Sonnet na execução.
- Subagentes em `.claude/agents/`, cada um com modelo fixo:
  - `buscador` (Haiku): localizar código e responder "onde fica X". Só leitura.
  - `testador` (Haiku): rodar o teste da área alterada e resumir o resultado.
  - `implementador` (Sonnet): executar uma mudança já planejada e delimitada.
- Só delegue tarefas bem separadas: o subagente começa sem contexto. Perguntas curtas sobre arquivos já lidos na conversa ficam com o agente principal.

## Hábitos de sessão (economia de limite)

- **Uma tarefa por conversa.** Terminou e commitou? Rode `/clear` antes da próxima. Uma conversa longa é relida inteira a cada mensagem.
- **Conversa longa que precisa continuar:** rode `/compact` antes de se afastar.
- **Ajuste simples de configuração** (modelo, permissões, variáveis): edite `.claude/settings.json` direto. Não chame a skill `update-config`: ela carrega um esquema enorme e já chegou a 30% do uso.
- **Conectores do claude.ai:** neste projeto só servem **Render** (acompanhar deploy) e **GitHub**. Gmail, Calendar, Drive e Slides não têm uso aqui e pesam a cada requisição: desligue-os em `/mcp` ou nas configurações do claude.ai (é por conta, não dá para desligar só alguns por arquivo do projeto). O deploy continua automático a cada push no branch.
- **Conferir o consumo:** `/usage` (por skill e subagente) e `/cost` (por modelo).
