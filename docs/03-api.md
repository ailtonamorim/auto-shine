# 03 — API

Todas as respostas são JSON. Erros vêm como `{ "error": "mensagem" }`; alguns trazem também `code` (ex.: `TRANSICAO_INVALIDA`, `SERVICO_ALTERADO`, `REVISAO_DESATUALIZADA`).

## Autenticação

- Os logins devolvem um **JWT**. Envie-o em `Authorization: Bearer <token>` nas rotas protegidas.
- O token tem papel (`client`, `partner` ou `admin`) e vale por `SESSION_MAX_MINUTES` (padrão 15 min).
- Um reinício do servidor invalida todos os tokens: cada token leva o identificador da inicialização em que foi emitido.
- Bloqueio, suspensão ou troca de senha invalidam os tokens da conta (`authVersion`).
- O login também grava o token em um cookie HttpOnly por papel (`autoshine_cliente`, `autoshine_parceiro`, `autoshine_admin`). O cookie só libera a abertura das páginas protegidas; as APIs exigem o cabeçalho.

Legenda da coluna **Acesso**: 🌐 público · 👤 cliente · 🏪 parceiro · 🛡️ admin.

Códigos comuns: `400` dados inválidos · `401` sem token ou sessão expirada · `403` papel errado, conta bloqueada ou recurso de outra pessoa · `404` não encontrado · `409` conflito (horário ocupado, revisão desatualizada, serviço alterado) · `422` imagem recusada pela moderação · `429` limite de tentativas.

## Limites de requisição

Contados por IP + método + caminho, em memória (zeram quando o servidor reinicia).

| Limitador | Janela | Máximo | Onde |
| --- | --- | --- | --- |
| `limitarAuth` | 15 min | 30 | Logins, cadastros, troca de senha |
| `limitarReset` | 1 h | 5 | Recuperação de senha |
| `limitarVerificacao` | 1 h | 10 | Verificação de e-mail |
| `limitarValidacoes` | 10 min | 60 | CPF, CNPJ, CEP, geocoding, código de retirada |
| `limitarUploads` | 10 min | 40 | Upload e moderação de imagem |

## Cliente — autenticação e perfil

| Método | Rota | Acesso | Corpo / parâmetros | Descrição |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/signup` | 🌐 | `nome, email, senha, cpf, telefone` | Cadastra cliente e envia o e-mail de confirmação |
| POST | `/api/auth/login` | 🌐 | `email, senha` | Devolve `{ token, user }` |
| GET | `/api/auth/me` | 👤 | — | Dados da sessão atual |
| GET | `/api/auth/config` | 🌐 | — | Diz ao front se o login com Google está ativo |
| POST | `/api/auth/logout` | 🌐 | `?papel=`, `?conta=` | Apaga o cookie da conta informada (um cookie por conta: outra conta aberta em outra aba continua logada) |
| POST | `/api/auth/sessao`, `/api/auth/sessao-parceiro` | token do cliente / do parceiro | — | Renova o cookie das páginas a partir do token da aba. Chamado ao voltar para a aba: sair da mesma conta em outra aba não derruba esta. Não entra na auditoria |
| GET | `/auth/google` | 🌐 | `?next=`, `?modo=cadastro`, `?parceiro=1`, `?cnpj=` | Inicia o login com Google |
| GET | `/auth/google/callback` | 🌐 | — | Retorno do Google; redireciona com o token |
| GET | `/auth/logout` | 🌐 | `?conta=` | Sai da conta de cliente informada e redireciona |
| GET | `/api/profile` | 👤 | — | Dados, foto e endereços |
| PUT | `/api/profile` | 👤 | `nome, telefone, ...` | Atualiza dados pessoais |
| POST | `/api/profile/avatar` | 👤 | imagem em base64 | Troca a foto (passa pela moderação) |
| DELETE | `/api/profile/avatar` | 👤 | — | Remove a foto |
| POST | `/api/profile/password` | 👤 | senha atual e nova | Troca a senha e encerra as outras sessões |
| POST | `/api/profile/address` | 👤 | endereço | Adiciona endereço |
| PUT | `/api/profile/address/:id` | 👤 | endereço | Atualiza endereço |
| DELETE | `/api/profile/address/:id` | 👤 | — | Remove endereço |

## Textos impróprios

Toda rota `/api` (exceto `/api/admin`) que recebe JSON em `POST`, `PUT` ou `PATCH` passa pelo middleware `texto-improprio`: se algum texto livre tiver palavra obscena ou ofensiva, a resposta é 400 com `{ error, campo }`. Senha, e-mail, login, documentos, links, imagens, datas e códigos ficam de fora. A lista fica em `public/assets/js/texto-improprio.js`, usada também pelo navegador antes de enviar os formulários.

## Verificação de e-mail e senha

| Método | Rota | Acesso | Corpo | Descrição |
| --- | --- | --- | --- | --- |
| POST | `/api/verificacao-email/solicitar` | 🌐 | `email, tipo` | Envia um novo código de 6 dígitos (válido por 30 min) |
| POST | `/api/verificacao-email/confirmar` | 🌐 | `email, tipo, codigo` | Confirma o e-mail com o código. Errado: `EMAIL_CODIGO_INVALIDO`; na 5ª tentativa: `EMAIL_CODIGO_BLOQUEADO` (pedir novo código) |
| POST | `/api/verificacao-email/vincular` | 🌐 | dados do parceiro | Vincula um e-mail a um parceiro antigo sem e-mail |
| POST | `/api/reset-senha/solicitar` | 🌐 | `email` | Envia link de recuperação (válido por 1 h). Responde igual exista ou não a conta |
| POST | `/api/reset-senha/confirmar` | 🌐 | `token`, nova senha | Define a nova senha |

## Lojas e serviços

| Método | Rota | Acesso | Corpo / parâmetros | Descrição |
| --- | --- | --- | --- | --- |
| GET | `/api/lojas` | 🌐 | — | Lojas aprovadas e ativas, com preço "a partir de" |
| GET | `/api/lojas/:id` | 🌐 | — | Perfil completo da loja |
| GET | `/api/lojas/:id/disponibilidade` | 🌐 | `?servicoId=&data=AAAA-MM-DD&ignorarAgendamentoId=` | Horários com vaga no dia |
| GET | `/api/lojas/minhas` | 🏪 | — | Lojas do parceiro logado |
| POST | `/api/lojas` | 🏪 | dados da loja | Cria loja (fica aguardando aprovação). Exige `cnpj` válido, que não pode ser de loja de outro parceiro |
| PUT | `/api/lojas/:id` | 🏪 | dados da loja | Atualiza a própria loja |
| DELETE | `/api/lojas/:id` | 🏪 | — | Exclui a própria loja e seus dados. Loja com agendamentos não pode ser excluída (409), para não apagar o histórico |
| POST | `/api/lojas/:lojaId/servicos` | 🏪 | `nome, descricao, preco, duracao, inclusos, etapas, produtos, orientacoes, garantia` | Cria serviço (`duracao` no formato `HH:MM`) |
| PUT | `/api/lojas/:lojaId/servicos/:id` | 🏪 | idem | Atualiza serviço |
| DELETE | `/api/lojas/:lojaId/servicos/:id` | 🏪 | — | Remove serviço |

## Agendamentos

| Método | Rota | Acesso | Corpo / parâmetros | Descrição |
| --- | --- | --- | --- | --- |
| POST | `/api/agendamentos` | 👤 | `lojaId, servicoId, data, hora, veiculo, notas, formaPagamento, servicoEsperado?` | Cria pedido `pendente`. `servicoEsperado` (`nome, preco, duracao`) devolve 409 `SERVICO_ALTERADO` se o serviço mudou |
| GET | `/api/agendamentos/me` | 👤 | — | Agendamentos do cliente, com histórico e permissões |
| GET | `/api/agendamentos/:id/disponibilidade` | 👤 | `?data=` | Horários para reagendar |
| PUT | `/api/agendamentos/:id` | 👤 | `data, hora, ..., motivo, revisao` | Altera ou reagenda (volta a `pendente`) |
| PUT | `/api/agendamentos/:id/cancelar` | 👤 | `motivo, revisao` | Cancela dentro do prazo |
| PUT | `/api/agendamentos/:id/alteracoes/lidas` | 👤 | `ids` | Marca avisos de alteração como vistos |
| GET | `/api/agendamentos/dono` | 🏪 | — | Agendamentos das lojas do parceiro |
| GET | `/api/agendamentos/:id/dono/disponibilidade` | 🏪 | `?data=` | Horários para reagendar |
| PUT | `/api/agendamentos/:id/dono` | 🏪 | `data, hora, ..., motivo, revisao` | Altera o agendamento |
| PUT | `/api/agendamentos/:id/dono/cancelar` | 🏪 | `motivo, revisao` | Cancela com motivo |
| PUT | `/api/agendamentos/:id/dono/duracao` | 🏪 | duração em minutos | Define a duração de reserva antiga sem esse dado |
| PUT | `/api/agendamentos/:id/status` | 🏪 | `status: "confirmado"`, `revisao` | Confirma um pendente |
| POST | `/api/agendamentos/dono/retirada` | 🏪 | `codigo` | Finaliza pelo código de retirada |
| PUT | `/api/agendamentos/:id/dono/alteracoes/lidas` | 🏪 | `ids` | Marca avisos como vistos |
| DELETE | `/api/agendamentos/:id` | 🏪 | — | Sempre recusado: agendamentos não são excluídos, só cancelados |

## Avaliações, favoritos e denúncias

| Método | Rota | Acesso | Corpo | Descrição |
| --- | --- | --- | --- | --- |
| GET | `/api/avaliacoes/loja/:lojaId` | 🌐 | — | Avaliações visíveis da loja |
| POST | `/api/avaliacoes` | 👤 | `lojaId, nota (1–5), comentario, fotoUrl?` | Exige atendimento finalizado; uma por loja |
| GET | `/api/favoritos` | 👤 | — | Lojas favoritas |
| POST | `/api/favoritos/:lojaId` | 👤 | — | Favorita |
| DELETE | `/api/favoritos/:lojaId` | 👤 | — | Desfavorita |
| POST | `/api/denuncias` | 👤 | `tipo, motivo, detalhes, lojaId?, avaliacaoId?, agendamentoId?` | Abre denúncia. Denúncia de loja exige `agendamentoId` de um agendamento do próprio cliente nessa loja (403 se não houver) |
| POST | `/api/denuncias/:id/responder` | 🏪 | `respostaLoja` + anexos (multipart) | Defesa do parceiro |
| GET | `/api/denuncias/:id/anexos/:filename` | 🏪 | — | Baixa anexo da própria defesa |

## Parceiro

| Método | Rota | Acesso | Corpo | Descrição |
| --- | --- | --- | --- | --- |
| POST | `/api/dono/cadastro` | 🌐 | `nome, login, email, cnpj?, senha` | Cadastra parceiro (CNPJ opcional; se vier, é validado) |
| POST | `/api/dono/login` | 🌐 | `login, senha` | Devolve `{ token, dono }` |
| GET | `/api/dono/me` | 🏪 | — | Perfil |
| PUT | `/api/dono/me` | 🏪 | dados do perfil | Atualiza perfil (devolve novo token) |
| GET | `/api/dono/notificacoes` | 🏪 | — | Notificações do painel |
| PATCH | `/api/dono/notificacoes/:id/lida` | 🏪 | — | Marca como lida |
| GET | `/api/dono/denuncias` | 🏪 | — | Denúncias contra suas lojas |

## Utilitários

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| GET | `/api/validacoes/cpf/:cpf` | 🌐 | Valida dígitos e, com SERPRO configurado, consulta a Receita |
| GET | `/api/validacoes/cnpj/:cnpj` | 🌐 | Valida e consulta a BrasilAPI (razão social e situação) |
| GET | `/api/validacoes/cep/:cep` | 🌐 | Endereço pelo CEP |
| GET | `/api/geocode?endereco=` | 🌐 | Endereço → coordenadas |
| GET | `/api/geocode/reverso?lat=&lon=` | 🌐 | Coordenadas → endereço |
| POST | `/api/moderacao/imagem` | 👤/🏪 | Pré-valida uma imagem sem gravar |
| POST | `/api/uploads/imagem` | 👤/🏪 | Valida, modera e grava; devolve `{ url }` |

## Admin (`/api/admin`)

Todas exigem token de admin, menos o login.

| Método | Rota | Descrição |
| --- | --- | --- |
| POST | `/login` | `login, senha` → token de admin |
| GET | `/dashboard` | Indicadores; `?periodo=` (dias) ou `?inicio=&fim=` (até 366 dias) |
| GET | `/auditoria` | Trilha de auditoria com filtros e paginação |
| GET | `/auditoria/acoes` | Lista de ações para o filtro |
| GET | `/lojas-favoritadas` | Ranking de favoritos |
| GET · PUT | `/lojas/:id` | Detalhe e edição de loja |
| PUT | `/lojas/:id/aprovar` · `/bloquear` · `/desbloquear` · `/inativar` | Moderação de loja (`DELETE /lojas/:id` também inativa) |
| GET | `/usuarios` · `/donos` | Listas de clientes e parceiros |
| GET · PUT · DELETE | `/usuarios/:id` · `/donos/:id` | Detalhe, edição e exclusão |
| PUT | `/usuarios/:id/bloquear` · `/desbloquear` (idem `/donos`) | Bloqueio |
| PUT | `/usuarios/:id/suspensao/suspender` · `/reativar` (idem `/donos`) | Suspensão de 30 dias |
| GET | `/agendamentos` | Todos os agendamentos |
| PUT | `/agendamentos/:id/status` | `status, motivo, revisao` — muda status com justificativa |
| DELETE | `/agendamentos/:id` | Exclui agendamento |
| GET · PUT · DELETE | `/avaliacoes`, `/avaliacoes/:id` | Moderação de avaliações |
| PUT | `/avaliacoes/:id/bloquear` · `/desbloquear` | Oculta ou reexibe |
| GET | `/denuncias` | Lista denúncias |
| GET | `/denuncias/:id/anexos/:filename` | Anexos da defesa |
| PATCH | `/denuncias/:id` | `status, parecerAdmin` — concluir exige parecer |
| DELETE | `/denuncias/:id` | Exclui denúncia |

A lista de lojas do admin aceita os filtros `health` (`HEALTHY`, `WARNING`, `CRITICAL`), `statusAprovacao` e `bloqueado`.

## Páginas

`GET /` serve `index.html`; `GET /:page` serve só as páginas HTML de `public/` que existem. As páginas `agendamento.html`, `favoritos.html`, `meus-agendamentos.html` e `perfil-usuario.html` exigem o cookie de cliente; `perfil-dono.html` exige o de parceiro. Sem o cookie, o usuário vai para `cadastro.html` em modo de login. `admin.html` abre sempre (tem tela de login própria); os dados do painel exigem o token de admin.
