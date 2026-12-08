# 06 — Segurança e privacidade

## Autenticação e sessão

| Item | Como funciona | Onde |
| --- | --- | --- |
| Senhas | bcrypt. Política: ao menos 8 caracteres, com letras e números, até 72 bytes (limite do bcrypt, sem truncar em silêncio). A mesma regra roda no navegador e no servidor | `public/assets/js/politica-senha.js`, `src/utils/senha.js` |
| Token | JWT assinado com `JWT_SECRET`, com papel (`client`, `partner`, `admin`), validade de `SESSION_MAX_MINUTES` (1 a 1440, padrão 15) | `src/utils/tokens.js` |
| Reinício | Cada token leva o id da inicialização do servidor; após um deploy ou o Render acordar, todos precisam entrar de novo | `daInicializacaoAtual` |
| Revogação | `authVersion` da conta sobe em bloqueio, suspensão e troca de senha; tokens antigos deixam de valer | `src/middlewares/auth.js` |
| Cookies | Um cookie HttpOnly por papel (`autoshine_cliente`, `autoshine_parceiro`, `autoshine_admin`), `SameSite=Lax`, `Secure` em produção. Entrar como parceiro não derruba o login de cliente em outra aba | `src/middlewares/auth.js` |
| Páginas | O cookie só libera a abertura das páginas protegidas. Os dados vêm das APIs, que exigem `Authorization: Bearer` | `autorizarPagina` |
| Admin | Credenciais só no ambiente (`ADMIN_LOGIN`, `ADMIN_SENHA`); não existe conta de admin no banco | `AdminAuthService` |
| Códigos e links de e-mail | Código de confirmação de e-mail (6 dígitos, 30 min, 5 tentativas) e token de recuperação de senha (1 h) são guardados como hash SHA-256; o banco nunca tem o valor em claro | `src/utils/verificacao-email.js`, `RecuperacaoSenhaService` |

## Autorização

- Cada rota declara o papel exigido (`autenticarUsuario`, `autenticarDono`, `autenticarAdmin`).
- Os services conferem se o recurso pertence a quem pede: o parceiro só mexe nas próprias lojas, serviços, agendamentos e denúncias; o cliente só nos próprios agendamentos, endereços e favoritos.
- Conta bloqueada ou suspensa recebe 403 em qualquer rota autenticada.

## Limites e cabeçalhos

- Limitadores por IP para login, cadastro, recuperação de senha, verificação de e-mail, validações e uploads (tabela em [03 — API](03-api.md#limites-de-requisição)). Excedeu, a resposta é 429.
- Cabeçalhos em toda resposta: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self), camera=(), microphone=()`.
- O servidor só entrega as páginas HTML de `public/` e a pasta `assets`; nada mais do projeto é acessível pela web.
- Corpo JSON limitado a 8 MB.

## Dados pessoais

### Exposição

- Dados públicos (perfil da loja, avaliações) mostram e-mail, CPF e CNPJ mascarados (`src/utils/serializers.js`, `masking.js`).
- O CPF/CNPJ completo só aparece para o próprio dono da conta e para o admin.
- Logs usam máscaras; erros inesperados respondem uma mensagem genérica.

### Dados sensíveis no banco

`src/utils/crypto.js` implementa criptografia AES-256-GCM (`DATA_ENCRYPTION_KEY`), índice HMAC-SHA256 para busca (`DATA_INDEX_KEY`) e rotação de chaves (`*_PREVIOUS`). Estado atual:

- A leitura (`descriptografarSeNecessario`) aceita valores cifrados e em texto, então dados cifrados por versões anteriores continuam legíveis.
- **Os cadastros atuais gravam e-mail, CPF, telefone e CNPJ em texto.** O script `scripts/migrar-dados-sensiveis.js` cifra registros existentes, mas o fluxo de cadastro não chama `criptografar`.
- As chaves são obrigatórias para o servidor subir e **não podem ser trocadas** sem o procedimento de rotação, ou os dados já cifrados ficam ilegíveis.

## Uploads e moderação de imagens

Toda imagem enviada (foto de perfil, fotos da loja, foto de avaliação) passa por `ImagemService`:

1. Formato verificado pelos bytes do arquivo (PNG, JPG, WEBP), não pela extensão.
2. Até 5 MB e limite de pixels (`IMAGE_MAX_PIXELS`).
3. Moderação pelo **Sightengine** (`nudity-2.1`, `weapon`, `gore-2.0`). Nota acima de `IMAGE_MODERATION_BLOCK_THRESHOLD` (0,8) bloqueia com 422. Arma de brinquedo e roupa de praia não bloqueiam.
4. Alternativa: outro serviço por `IMAGE_MODERATION_API_URL`.
5. Se o serviço externo cair, o upload segue só com a validação de formato, a não ser que `IMAGE_MODERATION_REQUIRED=true`.
6. Gravação no Cloudinary, ou em `public/assets/uploads` sem Cloudinary.

Anexos de defesa de denúncia (PNG, JPG, PDF) também são validados pelo conteúdo e só são baixados pelo parceiro dono da loja e pelo admin.

## Trilha de auditoria

`src/middlewares/auditoria.js` + `src/utils/auditoria.js`.

- Registra as ações reconhecidas de cliente, parceiro, admin e anônimo: logins (inclusive os que falham), cadastros, agendamentos, avaliações, denúncias, edições, aprovações, bloqueios, exclusões e consultas do admin a dados pessoais.
- Cada registro tem perfil, autor, ação, entidade e id, método, rota, status HTTP, sucesso, IP e navegador.
- O IP real vem de `cf-connecting-ip` (Cloudflare), `true-client-ip` ou `x-forwarded-for`, nessa ordem.
- O corpo do pedido é copiado sem campos cujo nome lembre senha, token, segredo, código, hash, cookie ou autorização, e sem imagens; e-mail, CPF e telefone ficam mascarados.
- A gravação é feita depois da resposta e uma falha nela não afeta o usuário.
- Retenção de 180 dias (`AUDITORIA_DIAS`), com limpeza diária.
- Consulta somente leitura na aba **Auditoria** do painel admin.

## LGPD

- Termos de uso e política de privacidade em `termos.html` e `privacidade.html`.
- Coleta mínima: CPF do cliente e CNPJ do parceiro para identificação; localização só quando o usuário pede.
- O admin pode excluir contas; o histórico de agendamentos e avaliações fica sem vínculo com a pessoa.
- A auditoria não guarda senhas, tokens nem imagens e é apagada após o prazo de retenção.

## Segredos

- `.env` fica fora do git (`.gitignore`); `.env.example` traz só nomes e exemplos.
- No Render, segredos ficam no painel (`sync: false` em `render.yaml`).
- `npm run check` e `scripts/verify-security.js` ajudam a conferir a configuração antes de publicar.
