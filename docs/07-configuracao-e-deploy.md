# 07 — Configuração, deploy e operação

## Rodar localmente

Requisitos: Node.js 24 e PostgreSQL.

```bash
npm install
cp .env.example .env        # preencha DATABASE_URL e as chaves obrigatórias
npm run build               # gera o Prisma Client e aplica as migrations
npm run seed                # dados de demonstração
npm run dev                 # http://localhost:3000
```

Para gerar as chaves de dados (32 bytes em base64):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Variáveis de ambiente

O servidor não sobe sem as obrigatórias (`src/config/env.js`) e mostra quais faltam.

### Obrigatórias

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | Conexão PostgreSQL |
| `JWT_SECRET` | Assinatura dos tokens |
| `SESSION_SECRET` | Sessão do fluxo Google OAuth |
| `ADMIN_LOGIN`, `ADMIN_SENHA` | Credenciais do painel admin |
| `DATA_ENCRYPTION_KEY`, `DATA_INDEX_KEY` | Chaves AES e HMAC (base64, 32 bytes). Não trocar sem rotação |

### Gerais

| Variável | Padrão | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Porta HTTP |
| `APP_URL` | — | Endereço usado nos links dos e-mails (em produção, a URL HTTPS real) |
| `NODE_ENV` | — | `production` liga o cookie `Secure` |
| `SESSION_MAX_MINUTES` | `15` | Duração do login (1 a 1440) |
| `AGENDAMENTO_ANTECEDENCIA_MINUTOS` | `120` | Prazo do cliente para alterar/cancelar (0 a 10080) |
| `PLATFORM_COMMISSION_RATE_PERCENT` | `10` | Comissão ilustrativa do dashboard |
| `AUDITORIA_DIAS` | `180` | Retenção da auditoria |

### Rotação de chaves

`DATA_ENCRYPTION_KEY_ID`, `DATA_ENCRYPTION_KEY_PREVIOUS`, `DATA_ENCRYPTION_KEY_PREVIOUS_ID`, `DATA_INDEX_KEY_PREVIOUS`. Para trocar a chave: mova a atual para `_PREVIOUS`, defina a nova e rode `scripts/migrar-dados-sensiveis.js` para recifrar. Só remova a anterior depois.

### E-mail

| Variável | Uso |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | SMTP próprio (Brevo, porta 2525). Tem prioridade |
| `EMAIL_USER`, `EMAIL_PASS` | Gmail com senha de app, usado sem `SMTP_*` |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | Remetente (precisa estar verificado no provedor) |
| `NOTIFICACOES_EMAIL_ATIVAS` | `false` grava a fila mas não envia |
| `NOTIFICACOES_INTERVALO_MS` | Intervalo da fila (padrão 15000) |

### Integrações

| Variável | Uso |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Login com Google. Cadastre a URL de callback no Google Cloud Console |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Fotos no Cloudinary (sem elas, `public/assets/uploads`) |
| `IMAGE_MODERATION_ENABLED`, `IMAGE_MODERATION_REQUIRED` | Liga a moderação; exige que o serviço responda |
| `SIGHTENGINE_API_USER`, `SIGHTENGINE_API_SECRET` | Moderação pelo Sightengine |
| `IMAGE_MODERATION_API_URL`, `IMAGE_MODERATION_API_TOKEN`, `IMAGE_MODERATION_TIMEOUT_MS` | Serviço de moderação alternativo |
| `IMAGE_MODERATION_BLOCK_THRESHOLD`, `IMAGE_MODERATION_BLOCK_CATEGORIES`, `IMAGE_MAX_PIXELS` | Ajustes da moderação |
| `SERPRO_CPF_API_URL`, `SERPRO_CPF_BEARER_TOKEN` ou `SERPRO_CPF_CONSUMER_KEY` + `SERPRO_CPF_CONSUMER_SECRET`, `SERPRO_CPF_TOKEN_URL` | Consulta de CPF no SERPRO |
| `GEOCODING_USER_AGENT` | Identificação enviada ao Nominatim (exigida pelos termos de uso) |

## Publicação no Render

Descrita em [`render.yaml`](../render.yaml):

- **Serviço web** `autoshine`: build `npm install && npx prisma generate && npx prisma migrate deploy && node prisma/seed.js`; start `node server.js`.
- **Banco** `autoshine-db` (PostgreSQL), ligado por `DATABASE_URL`.
- `JWT_SECRET` e `SESSION_SECRET` são gerados pelo Render. `ADMIN_SENHA`, chaves de dados, SMTP, Cloudinary, Sightengine e Google ficam só no painel.
- Cada push no branch configurado gera deploy automático. O seed só cria o que falta.
- O plano gratuito bloqueia as portas SMTP 25, 465 e 587 (por isso Brevo na 2525) e "dorme" sem uso: o primeiro acesso leva cerca de 50 s.
- Como o reinício invalida os tokens, todo deploy desloga todo mundo.

Também há `railway.toml`/`railway.json` para publicar no Railway com os mesmos comandos.

Site publicado: https://auto-shine-jepz.onrender.com

### Antes de publicar

```bash
npm run check   # sintaxe e páginas
npm test        # suíte completa
```

## Fila de e-mails

Tabela `notificacao_fila`, processada por `src/services/fila-notificacoes.js`.

- O aviso é gravado na mesma transação da alteração do agendamento: se a alteração falhar, nada entra na fila; se der certo, o aviso não se perde mesmo com o e-mail fora do ar.
- Falhas temporárias são repetidas após 1 min e 5 min. Na 3ª falha, ou se o endereço for recusado, a linha fica `FALHA` com o erro em `ultima_falha`.
- Entrega "pelo menos uma vez": se o servidor cair logo após enviar e antes de registrar, o e-mail pode sair de novo.
- Sem e-mail configurado, os avisos ficam `PENDENTE` até a configuração.

Consultas úteis:

```sql
-- Situação da fila
SELECT status, count(*) FROM notificacao_fila GROUP BY status;

-- Falhas
SELECT tipo, destinatario_email, tentativas, ultima_falha
FROM notificacao_fila WHERE status = 'FALHA';

-- Reenviar uma falha
UPDATE notificacao_fila
SET status = 'PENDENTE', tentativas = 0, proxima_tentativa_em = now()
WHERE id = '...';
```

## Outras consultas de operação

```sql
-- Lojas aguardando aprovação
SELECT id, nome, "createdAt" FROM "Loja" WHERE "statusAprovacao" = 'pendente';

-- Lojas em estado crítico e motivos
SELECT id, nome, health_reasons FROM "Loja" WHERE health_status = 'critical';

-- Últimas ações de um admin
SELECT created_at, acao, rota, status FROM "RegistroAuditoria"
WHERE perfil = 'admin' ORDER BY created_at DESC LIMIT 50;

-- Logins que falharam por IP nas últimas 24 h
SELECT ip, count(*) FROM "RegistroAuditoria"
WHERE acao ILIKE 'Login%' AND sucesso = false AND created_at > now() - interval '1 day'
GROUP BY ip ORDER BY 2 DESC;
```

## Problemas comuns

| Sintoma | Causa provável |
| --- | --- |
| Servidor encerra com "Configuracao obrigatoria ausente" | Falta variável obrigatória no `.env` ou no painel |
| Todos foram deslogados | Houve deploy ou reinício (comportamento esperado) |
| E-mails não chegam | `SMTP_*` ausente, porta bloqueada ou `EMAIL_FROM` não verificado. Veja a fila |
| Upload recusado com 422 | Moderação bloqueou a imagem |
| Upload recusado com 503 | `IMAGE_MODERATION_REQUIRED=true` e o serviço de moderação fora do ar |
| Loja não aparece na busca | Ainda `pendente`, bloqueada, inativa ou parceiro bloqueado |
| Consulta de CNPJ falha | BrasilAPI fora do ar ou limite de requisições |
| Login com Google não aparece | `GOOGLE_CLIENT_ID`/`SECRET` ausentes (`/api/auth/config` informa) |
