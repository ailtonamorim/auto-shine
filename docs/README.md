# Documentação do AutoShine (LavaJá)

Documentação técnica do marketplace de lava-jatos. O [README da raiz](../README.md) traz o resumo e os comandos para subir o projeto; esta pasta detalha cada parte.

| Documento | Para quem | Conteúdo |
| --- | --- | --- |
| [01 — Visão geral](01-visao-geral.md) | Todos | O que o sistema faz, perfis de usuário e funcionalidades |
| [02 — Arquitetura](02-arquitetura.md) | Desenvolvedores | Camadas, caminho de uma requisição, rotinas em segundo plano |
| [03 — API](03-api.md) | Desenvolvedores (site e app) | Todas as rotas HTTP, autenticação exigida e limites |
| [04 — Banco de dados](04-banco-de-dados.md) | Desenvolvedores | Modelos do Prisma, relações e diagrama |
| [05 — Regras de negócio](05-regras-de-negocio.md) | Todos | Agendamentos, aprovação de lojas, denúncias, avaliações, saúde das lojas |
| [06 — Segurança e privacidade](06-seguranca.md) | Desenvolvedores e avaliadores | Sessões, criptografia, limites, moderação, auditoria, LGPD |
| [07 — Configuração, deploy e operação](07-configuracao-e-deploy.md) | Quem publica e mantém | Variáveis de ambiente, Render, fila de e-mails, consultas úteis |
| [08 — Testes](08-testes.md) | Desenvolvedores | Como rodar e o que cada arquivo de teste cobre |
| [09 — Front-end e app](09-front-end-e-app.md) | Desenvolvedores | Páginas do site, scripts, tema e app Expo |

A pasta [`historico/`](historico/) guarda anotações antigas do grupo (unificação dos projetos, guia de classificação de dados). Elas descrevem versões anteriores e não valem como referência do código atual.

## Convenções

- Código, tabelas e mensagens estão em português. Os papéis no token são `client`, `partner` e `admin`; no texto, **cliente**, **parceiro** (dono do lava-jato) e **admin**.
- O nome interno é **AutoShine**; a marca mostrada ao cliente é **LavaJá**.
- Caminhos de arquivo são relativos à raiz do repositório.
