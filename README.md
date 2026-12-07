# AutoShine Marketplace (LavaJá)

Marketplace de lava-jatos e estética automotiva. O cliente encontra lojas, compara preços e avaliações, agenda um horário e avalia o serviço; o parceiro (dono do lava-jato) gerencia loja, serviços e agenda; a administração aprova lojas, modera conteúdo e acompanha indicadores. Para o cliente, a marca exibida é **LavaJá**.

- Site publicado: https://auto-shine-jepz.onrender.com
- Site e servidor: esta pasta. App de celular do cliente: [`app/`](app/).
- Documentação completa (API, banco, regras, segurança, deploy, testes): [`docs/`](docs/README.md).

## Tecnologias

- Node.js 24 + Express
- Prisma + PostgreSQL (26 migrations)
- HTML5, CSS3 e JavaScript puro no site, com tema claro/escuro por tokens CSS
- JWT com papéis `client`, `partner` e `admin`, gravado também em cookie HttpOnly para proteger as páginas
- Passport com Google OAuth 2.0 (login do cliente)
- Integrações: Brevo (e-mail por SMTP), Cloudinary (fotos), Sightengine (moderação de imagens), BrasilAPI (CNPJ) e Nominatim/OpenStreetMap (endereço → coordenadas)
- App de celular: Expo SDK 57 + React Native + TypeScript
- Hospedagem: Render (serviço web + PostgreSQL), descrita em `render.yaml`

## Telas

As páginas ficam em `public/` (estilos, scripts e imagens em `public/assets/`).

| Página | Conteúdo |
| --- | --- |
| `index.html` | Página inicial com caixa de busca, que abre a lista de lojas já filtrada (`servicos.html?q=...`) |
| `servicos.html` | Lista de lojas: busca por nome, bairro ou serviço; categorias; filtro de preço; ordenação por relevância, menor preço, melhor avaliação e distância |
| `mapa.html` | Mapa com as lojas, filtros e o botão "Traçar rota" (Google Maps) |
| `perfil.html` | Perfil da loja (`?shopId=`): serviços, preços, horários, formas de pagamento, fotos, avaliações e favorito |
| `agendamento.html` | Agendamento com horários livres e forma de pagamento |
| `meus-agendamentos.html` | Agendamentos do cliente: status, cancelamento com motivo, código de retirada e avaliação |
| `favoritos.html` | Lojas favoritas do cliente |
| `avaliacoes.html` | Avaliações de uma loja e publicação de nova avaliação |
| `login.html` e `cadastro.html` | Login e cadastro do cliente (e-mail e senha ou Google) |
| `perfil-usuario.html` | Dados e endereços do cliente |
| `cadastro-dono.html` e `perfil-dono.html` | Cadastro do parceiro com CNPJ e painel do parceiro (loja, serviços, agenda, agendamentos, notificações e denúncias) |
| `admin.html` | Painel administrativo |
| `verificar-email.html` e `reset-senha.html` | Confirmação de e-mail e recuperação de senha |
| `termos.html` e `privacidade.html` | Termos de uso e política de privacidade |

Na lista de lojas, cada cartão mostra o preço "A partir de", que é o serviço mais barato da loja. A ordenação "Mais baratos" e o filtro de preço usam esse valor.

### Painel administrativo

O painel oferece indicadores com filtros de hoje, 7 ou 30 dias ou intervalo personalizado (até 366 dias), fila de pendências (lojas aguardando aprovação, denúncias em aberto e agendamentos antigos sem resposta), gráficos diários de agendamentos e faturamento estimado, e rankings de lojas por agendamentos, avaliações e favoritos. Lojas cadastradas por parceiros aguardam aprovação antes de aparecer ao público.

O dashboard também apresenta GMV reservado, receita estimada da plataforma e ticket médio. Esses números são estimativas de reservas não canceladas, não pagamentos recebidos: o sistema ainda não tem checkout. Novos agendamentos guardam o preço do serviço no momento da reserva. A comissão ilustrativa é configurável por `PLATFORM_COMMISSION_RATE_PERCENT` (padrão de 10%).

O administrador pode bloquear e desbloquear usuários, parceiros, lojas e avaliações. Usuários e parceiros podem ser suspensos por 30 dias, com reativação automática no fim do prazo ou antecipada pelo painel. Lojas podem ser inativadas por 30 dias sem perder dados. Avaliações bloqueadas deixam de ser exibidas, mas ficam no painel para auditoria.

**Trilha de auditoria:** toda ação de cliente, parceiro e admin (logins, inclusive os que falham, agendamentos, avaliações, denúncias, edições, aprovações, bloqueios, exclusões e consultas do admin a dados pessoais) é gravada na tabela `RegistroAuditoria`, com quem fez, quando, o item afetado, o resultado, o IP e o navegador. Senhas, tokens e imagens nunca são gravados; e-mail, CPF e telefone ficam mascarados. A consulta fica na aba **Auditoria** do painel admin, somente leitura. Registros com mais de 180 dias são apagados automaticamente (ajustável com `AUDITORIA_DIAS`).

O painel mostra a saúde operacional de cada loja (saudável, alerta ou crítica), calculada a partir de cancelamentos e avaliações dos últimos 30 dias e do tempo desde o último agendamento concluído. A análise roda ao iniciar o servidor e diariamente às 02:00. A API aceita `health` (`HEALTHY`, `WARNING` ou `CRITICAL`), `statusAprovacao` e `bloqueado` em `/api/admin/stores`.

### Denúncias

O cliente pode denunciar uma loja ou uma avaliação. O parceiro é notificado e pode enviar uma defesa com texto e anexos. O administrador lê a denúncia e a defesa e dá o parecer: **procedente** (a loja é bloqueada) ou **rejeitada**.

## Agendamentos

Status: `pendente` → `confirmado` → `finalizado`, além de `cancelado` e `expirado`.

- O cliente só vê horários com vaga. Cada loja define dias, horários, horário de fechamento e capacidade simultânea.
- Só um agendamento pendente pode ser confirmado, e só um confirmado pode ser finalizado.
- Um pedido ainda pendente quando chega o horário marcado expira automaticamente.
- O cliente cancela ou reagenda com pelo menos 2 horas de antecedência (`AGENDAMENTO_ANTECEDENCIA_MINUTOS`, padrão 120). Fora do prazo, só o estabelecimento ou o admin abrem exceção, com justificativa.
- Agendamentos finalizados, cancelados ou expirados não podem ser alterados.
- Toda mudança fica no histórico (`AlteracaoAgendamento`), e um número de revisão impede alterações simultâneas conflitantes.

### Código de retirada

Quando o parceiro confirma, é gerado um código de 6 caracteres que **só o cliente vê**, e só depois da confirmação. Ao buscar o carro, o cliente mostra o código e o parceiro o digita (`POST /api/dono/retirada`) para finalizar o atendimento. Depois de finalizado, o cliente pode avaliar a loja; cada cliente avalia cada loja uma vez.

## Arquitetura (MVC em camadas)

O backend segue camadas com responsabilidade única. Uma requisição percorre:

```
rota (routes/) → controller (controllers/) → service (services/) → repository (repositories/) → Prisma/PostgreSQL
```

| Pasta | Responsabilidade |
| --- | --- |
| `server.js` | Ponto de entrada: valida o ambiente, sobe o HTTP e inicia as rotinas em segundo plano. |
| `src/app.js` | Monta o Express (sessão, segurança, rotas da API e páginas). |
| `src/config/` | Ambiente (`env.js`), banco (`database.js`), e-mail, Cloudinary, login com Google (`passport.js`) e caminhos (`paths.js`). |
| `src/routes/` | Só o mapa URL → middleware → ação. Cada arquivo também monta suas dependências (injeção de dependência). |
| `src/controllers/` | Classes que leem a requisição e escrevem a resposta HTTP. Não têm regra de negócio nem acesso ao banco. |
| `src/services/` | Classes com as regras de negócio. Lançam `HttpError` e não conhecem o Express. |
| `src/repositories/` | Classes que fazem as consultas ao Prisma. Única camada que fala com o banco. |
| `src/core/` | Classes base: `BaseController` (tratamento de erros), `BaseRepository` (CRUD genérico) e `HttpError`. |
| `src/middlewares/` | Autenticação, cabeçalhos de segurança, limites de requisição e upload de anexos. |
| `src/utils/` | Funções puras reaproveitadas (validações, agenda, criptografia, imagens, tokens). |
| `public/` | Views: páginas HTML e `assets/` (CSS, JS do navegador, imagens e uploads). |
| `prisma/` | Schema, migrations, seed e scripts de demonstração. |
| `scripts/` | Utilitários de linha de comando (`check.js`, `database-admin.js`, migrações de dados). |
| `tests/` | Testes automatizados (`node --test`). |
| `docs/` | Documentação técnica ([índice](docs/README.md)); anotações antigas do grupo em `docs/historico/`. |
| `app/` | Aplicativo de celular (Expo/React Native). |

Princípios aplicados:

- **Responsabilidade única (S):** cada classe cuida de uma coisa. Por exemplo, `ParceiroService` cuida das regras do parceiro e `DonoRepository` das consultas.
- **Aberto/fechado (O):** o tratamento de erros fica no `BaseController`, e cada controller só informa as mensagens próprias.
- **Substituição de Liskov (L):** todos os repositórios herdam de `BaseRepository` e podem ser usados no lugar dele.
- **Segregação de interfaces (I):** cada service recebe só os repositórios de que precisa.
- **Inversão de dependência (D):** os services recebem repositórios e serviços externos (e-mail, Google, geocodificação) pelo construtor. Por isso os testes trocam o banco por um falso sem mudar o código.

## Configuração

Copie `.env.example` para `.env` e preencha. As principais variáveis:

```env
DATABASE_URL="postgresql://usuario:senha@localhost:5432/autoshine?schema=public"
PORT=3000
APP_URL=http://localhost:3000
SESSION_SECRET=troque-para-uma-chave-segura
JWT_SECRET=troque-para-uma-chave-jwt-segura
SESSION_MAX_MINUTES=15
DATA_ENCRYPTION_KEY=
DATA_INDEX_KEY=
ADMIN_LOGIN=admin-local
ADMIN_SENHA=troque-esta-senha

# Login com Google
GOOGLE_CLIENT_ID=seu-google-client-id
GOOGLE_CLIENT_SECRET=seu-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback

# E-mail: SMTP próprio (ex.: Brevo, porta 2525) ou, sem SMTP_*, Gmail com EMAIL_USER/EMAIL_PASS
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_USER=seu-login@smtp-brevo.com
SMTP_PASS=sua-chave-smtp
EMAIL_FROM=remetente-verificado@exemplo.com
EMAIL_FROM_NAME=LavaJá

# Fotos (sem estas variáveis, as fotos são gravadas em public/assets/uploads)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Moderação de imagens
IMAGE_MODERATION_ENABLED=true
IMAGE_MODERATION_REQUIRED=false
SIGHTENGINE_API_USER=
SIGHTENGINE_API_SECRET=
IMAGE_MODERATION_BLOCK_THRESHOLD=0.8

GEOCODING_USER_AGENT="AutoShine Marketplace/1.0 contato@seudominio.com"
AGENDAMENTO_ANTECEDENCIA_MINUTOS=120
```

A lista completa, com SERPRO (CPF), rotação de chaves e opções de moderação, está em `.env.example`.

As chaves `DATA_ENCRYPTION_KEY` e `DATA_INDEX_KEY` **não podem ser trocadas** sem o procedimento de rotação (variáveis `_PREVIOUS`): os dados já gravados ficariam ilegíveis.

## Comandos

```bash
npm install
npm run build   # gera o Prisma Client e aplica as migrations
npm run seed    # dados de demonstração
npm run dev     # http://localhost:3000
```

Para validar o projeto:

```bash
npm run check
npm test
```

Os testes ficam em `tests/` (18 arquivos); cada área tem seu comando `npm run test:<área>`. Os testes `*-postgres.test.js` só rodam com `AGENDA_TEST_DATABASE_URL` apontando para um banco de teste. Detalhes em [docs/08-testes.md](docs/08-testes.md).

Os logins emitem JWTs com papel explícito e os gravam também em cookie HttpOnly, para que o servidor valide o acesso às páginas de cliente, parceiro e administração. As rotas do marketplace redirecionam sessões de parceiro e admin ao portal correspondente.

## Dados de demonstração

O seed cria lojas, serviços, avaliações, usuários demo e agendamentos fictícios dos últimos 30 dias para os indicadores e gráficos do painel. Ele também cria uma loja aguardando aprovação e três denúncias de exemplo. Rodar o seed de novo não desfaz o que foi feito durante uma demonstração.

| Comando | O que faz |
| --- | --- |
| `npm run seed` | Cria os dados de demonstração |
| `npm run demo:pendente` | Volta a loja "Lava Rápido Novo Horizonte" para aguardando aprovação |
| `npm run demo:denuncias` | Volta as três denúncias de exemplo ao estado inicial e desbloqueia as lojas e a avaliação envolvidas |
| `npm run demo:reset` | Executa os três comandos acima, para repetir a demonstração do zero |

Contas de demonstração:

- Cliente: `cliente@autoshine.local` / `cliente123` (tem agendamentos pendente, confirmado e finalizado)
- Parceiros: senha `autoshine123` para `shine-centro`, `detalhe-premium`, `prime-car-care`, `fastwash-marista`, `eco-brilho`, `studio-vitrificacao`, `truck-clean` e `mall-auto-spa`
- Parceiro com loja aguardando aprovação: `lava-rapido-novo` / `autoshine123`
- Admin: `ADMIN_LOGIN` e `ADMIN_SENHA` do ambiente

## Publicação (Render)

- `render.yaml` descreve o serviço web e o banco. O build instala as dependências, gera o Prisma Client, aplica as migrations e roda o seed (que só cria o que falta); o start roda `node server.js`.
- Cada push no branch configurado gera um deploy automático.
- Senhas e chaves (admin, SMTP, Cloudinary, Sightengine, Google) ficam só no painel do Render (`sync: false`), nunca no repositório.
- O plano gratuito bloqueia as portas SMTP 25, 465 e 587; por isso o e-mail usa o Brevo na porta 2525.
- No plano gratuito o serviço "dorme" sem uso, e o primeiro acesso pode levar cerca de 50 segundos.

## App de celular

O app do cliente fica em [`app/`](app/) e usa a mesma API do site. Tem login e cadastro, lista de lojas com busca, mapa com GPS e rota, perfil da loja com favorito, agendamento com forma de pagamento e lista de agendamentos com cancelamento e avaliação.

```bash
cd app
npm install
npx expo start
```

Por padrão o app usa o servidor publicado. Para apontar para outro servidor, defina `EXPO_PUBLIC_API_URL`.

## Integrações

### Google OAuth

Crie credenciais OAuth no Google Cloud Console e cadastre a URI de callback (`http://localhost:3000/auth/google/callback` em desenvolvimento). O login Google de cliente cria ou atualiza um `Usuario` real e entrega JWT para chamadas autenticadas.

### Validação de CPF

A rota `GET /api/validacoes/cpf/:cpf` valida os dígitos do CPF e, quando `SERPRO_CPF_API_URL` estiver configurada, consulta a API Consulta CPF do SERPRO usando `SERPRO_CPF_BEARER_TOKEN` ou o fluxo OAuth com `SERPRO_CPF_CONSUMER_KEY` e `SERPRO_CPF_CONSUMER_SECRET`.

### Validação de CNPJ

A rota `GET /api/validacoes/cnpj/:cnpj` valida os dígitos do CNPJ e consulta a BrasilAPI no servidor, que devolve a razão social e a situação cadastral. A consulta envia `User-Agent` (sem ele a BrasilAPI responde 403).

### Geocoding

O cadastro do parceiro busca as coordenadas pelo endereço e pode preencher o endereço pela localização atual. O servidor usa Nominatim/OpenStreetMap e envia o `GEOCODING_USER_AGENT` configurado.

### Fotos e moderação de imagens

Uploads em `POST /api/uploads/imagem` passam por validação do formato real (pelo conteúdo do arquivo, não pela extensão), tamanho (até 5 MB), dimensões e moderação antes de serem salvos. Com as variáveis do Cloudinary, as fotos vão para o Cloudinary; sem elas, para `public/assets/uploads`. A rota `POST /api/moderacao/imagem` pré-valida a imagem sem gravar.

A moderação usa o **Sightengine** quando `SIGHTENGINE_API_USER` e `SIGHTENGINE_API_SECRET` estão definidos: modelos `nudity-2.1`, `weapon` e `gore-2.0` (2 operações por imagem; o plano gratuito tem 2.000 por mês). Nudez, armas ou violência com nota acima de `IMAGE_MODERATION_BLOCK_THRESHOLD` (0.8) bloqueiam o upload com status 422. Arma de brinquedo e roupa de praia não bloqueiam.

Sem o Sightengine, é possível usar outro serviço por `IMAGE_MODERATION_API_URL`, que recebe `imagem`, `mimeType`, `nomeArquivo`, `escopo`, `tamanhoBytes` e `dimensoes` e pode responder com `allowed`, `blocked`, `flagged`, `score` ou `categories`/`category_scores`. Se o serviço externo estiver fora do ar, o upload segue só com a validação de formato, a menos que `IMAGE_MODERATION_REQUIRED=true`.

## E-mails

O sistema envia confirmação de e-mail no cadastro (link válido por 24 horas), recuperação de senha (link válido por 1 hora) e avisos de agendamento. Com `SMTP_HOST`, `SMTP_USER` e `SMTP_PASS`, usa esse servidor (em produção, o Brevo na porta 2525); senão, usa o Gmail com `EMAIL_USER` e `EMAIL_PASS`. O remetente é `EMAIL_FROM`, que precisa estar verificado no provedor.

### Notificações de agendamento

Toda mudança em um agendamento avisa a outra parte por e-mail, mostrando o que mudou (antes → agora), o motivo informado e o status atual.

| Evento | Quem recebe |
| --- | --- |
| Nova solicitação | Estabelecimento (pedido) e cliente (recibo) |
| Cliente altera, reagenda ou cancela | Estabelecimento |
| Estabelecimento altera, confirma, finaliza ou cancela | Cliente |
| Administrador altera | Cliente e estabelecimento |
| Expiração automática | Cliente e estabelecimento |

Definir a duração de uma reserva antiga não gera e-mail, porque só afeta a agenda interna.

Como funciona (transactional outbox):

- A notificação é gravada na tabela `notificacao_fila` **na mesma transação** da alteração e do histórico. Se a alteração falhar, nenhum aviso fica na fila. Se for confirmada, o aviso não se perde mesmo que o e-mail esteja fora do ar.
- `src/services/fila-notificacoes.js` roda junto com o servidor e envia a cada 15 s. Várias instâncias podem rodar ao mesmo tempo sem duplicar envios.
- Falhas temporárias são repetidas após 1 min e 5 min. Na 3ª falha, ou se o endereço for recusado, a linha fica com status `FALHA` e o erro em `ultima_falha`.
- A entrega é "pelo menos uma vez": se o servidor cair logo depois de enviar e antes de registrar o envio, o e-mail pode sair de novo uma vez.
- Sem e-mail configurado, os avisos ficam `PENDENTE` e são enviados quando o e-mail for configurado.

Variáveis opcionais: `NOTIFICACOES_EMAIL_ATIVAS=false` para não enviar (a fila continua sendo gravada) e `NOTIFICACOES_INTERVALO_MS` para mudar o intervalo.

Para consultar falhas: `SELECT tipo, destinatario_email, tentativas, ultima_falha FROM notificacao_fila WHERE status = 'FALHA';`. Para reenviar: `UPDATE notificacao_fila SET status = 'PENDENTE', tentativas = 0, proxima_tentativa_em = now() WHERE id = '...';`.

## Segurança

- Senhas com bcrypt; sessão em JWT com cookie HttpOnly.
- Criptografia AES-256-GCM com chaves rotacionáveis disponível em `src/utils/crypto.js`; hoje os cadastros novos gravam e-mail, CPF, telefone e CNPJ em texto (ver [docs/06-seguranca.md](docs/06-seguranca.md#dados-sensíveis-no-banco)).
- Limite de tentativas nas rotas de login, cadastro, recuperação de senha e validações.
- Cabeçalhos de segurança em todas as respostas; o servidor serve só as páginas HTML públicas e a pasta `assets`.
- Cada rota confere o papel (cliente, parceiro ou admin) e se o recurso pertence a quem pede.
- CPF, CNPJ, e-mails e nomes são mascarados nos dados públicos e nos logs.
- Uploads validados pelo conteúdo e moderados (ver "Fotos e moderação de imagens").

## Pendências conhecidas

- **Pagamento online.** Hoje o cliente escolhe a forma de pagamento e paga na loja; os valores do dashboard são estimativas.
- **Notificações push e WhatsApp.** Os avisos são só por e-mail.
- **App para o parceiro.** O app de celular cobre apenas o cliente.
- **Domínio próprio**, com e-mail do projeto como remetente.
- **Dividir `public/assets/js/app.js`**, que concentra todo o JavaScript do site, em módulos por página.
- **Preço médio automático.** O campo `precoMedio` da loja é digitado no cadastro; a lista já usa o serviço mais barato, mas o perfil da loja ainda mostra o valor digitado.
- **Nome do produto.** O site mostra LavaJá; código e e-mails ainda usam AutoShine.
