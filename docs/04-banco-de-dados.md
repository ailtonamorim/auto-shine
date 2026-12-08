# 04 — Banco de dados

PostgreSQL acessado pelo Prisma. O modelo fica em [`prisma/schema.prisma`](../prisma/schema.prisma); as mudanças de estrutura viram migrations em `prisma/migrations/` (`npm run migrate` em desenvolvimento, `npm run build` aplica em produção).

## Diagrama

```mermaid
erDiagram
    Usuario ||--o{ EnderecoUsuario : tem
    Usuario ||--o{ Agendamento : faz
    Usuario ||--o{ Avaliacao : escreve
    Usuario ||--o{ Favorito : marca
    Usuario ||--o{ Denuncia : abre
    Dono ||--o{ Loja : possui
    Loja ||--o{ ServicoLoja : oferece
    Loja ||--o{ Agendamento : recebe
    Loja ||--o{ Avaliacao : recebe
    Loja ||--o{ Favorito : "é favoritada"
    Loja ||--o{ Denuncia : "é denunciada"
    Loja ||--o{ Notificacao : recebe
    ServicoLoja ||--o{ Agendamento : "é reservado"
    Agendamento ||--o| Avaliacao : gera
    Agendamento ||--o{ AlteracaoAgendamento : histórico
    Agendamento ||--o{ Denuncia : cita
    Avaliacao ||--o{ Denuncia : "é denunciada"
```

`NotificacaoFila` e `RegistroAuditoria` não têm chave estrangeira: guardam cópias dos dados para sobreviver à exclusão dos registros de origem.

## Tabelas

### Contas

**`Usuario`** — cliente.

| Campo | Observação |
| --- | --- |
| `nome`, `email` (único), `cpf` (único), `telefone` | Gravados em texto. Valores criptografados por versões antigas (AES-256-GCM) ainda são lidos e descriptografados na saída. Ver [06 — Segurança](06-seguranca.md#dados-sensíveis-no-banco) |
| `senha` | Hash bcrypt; vazio em contas só Google |
| `googleId` | Vínculo com o Google |
| `fotoPerfilUrl` | Foto moderada |
| `bloqueado`, `suspensoAte` | Moderação do admin |
| `authVersion` | Incrementado em bloqueio, suspensão ou troca de senha para invalidar tokens |
| `emailVerificado*` | Confirmação de e-mail por código de 6 dígitos (guardado como hash ligado ao e-mail, vale 30 min; `emailVerificacaoTentativas` invalida o código na 5ª tentativa errada) |
| `resetToken`, `resetTokenExpiry` | Recuperação de senha (hash do token, expira em 1 h) |

**`EnderecoUsuario`** — endereços do cliente (`principal` marca o padrão). Apagados junto com o usuário.

**`Dono`** — parceiro. Mesmos campos de segurança do `Usuario`, com `login` (único) e `cnpj` (opcional: o CNPJ de cada negócio fica na loja).

### Lojas

**`Loja`**

| Campo | Observação |
| --- | --- |
| `nome`, `descricao`, `endereco`, `latitude`, `longitude`, `categoria` | Dados públicos |
| `cnpj` | CNPJ da loja (obrigatório e válido ao cadastrar). Um parceiro pode ter várias lojas, cada uma com o seu CNPJ; o mesmo CNPJ não pode estar em loja de outro parceiro |
| `fotoUrl`, `capaUrl`, `fotosAdicionais` | Fotos (as adicionais em texto separado por vírgula) |
| `precoMedio` | Digitado no cadastro; a lista usa o serviço mais barato |
| `formasPagamento`, `politicaCancelamento` | Texto exibido no perfil |
| `agendaDias` | Dias da semana de `0` (domingo) a `6`, ex. `"1,2,3,4,5,6"` |
| `agendaHorarios` | Horários de início, ex. `"08:00,09:30,11:00"` |
| `agendaFechamento` | Hora em que a loja fecha; um serviço não pode terminar depois |
| `agendaBloqueios` | JSON com datas/horários bloqueados |
| `capacidadeSimultanea` | Quantos carros atende ao mesmo tempo |
| `statusAprovacao` | `pendente`, `aprovada` ou `rejeitada`; só `aprovada` aparece ao público |
| `bloqueado`, `inativoAte` | Moderação |
| `healthStatus`, `healthReasons` | Saúde operacional (`healthy`, `warning`, `critical`) e motivos |

**`ServicoLoja`** — serviço com `preco`, `duracao` (texto no formato `HH:MM`, ex. `"01:30"`; serviços antigos como `"1h30"` continuam sendo lidos) e detalhes (`inclusos`, `etapas`, `produtos`, `orientacoes`, `garantia`). Apagado junto com a loja.

### Agendamentos

**`Agendamento`**

| Campo | Observação |
| --- | --- |
| `data` (`AAAA-MM-DD`), `hora` (`HH:MM`) | Texto, sempre no fuso `America/Sao_Paulo` |
| `status` | `pendente`, `confirmado`, `finalizado`, `cancelado`, `expirado` |
| `servicoNome`, `precoCentavos`, `duracaoMinutos` | Cópia do serviço no momento da reserva (o serviço pode mudar depois) |
| `duracaoAgendaMinutos` | Duração usada para ocupar a agenda |
| `valorServico` | Campo legado de preço |
| `veiculo`, `notas`, `formaPagamento` | Informados pelo cliente |
| `nomeCliente`, `emailCliente`, `lojaNome` | Cópia do momento da reserva: o histórico não muda se o cliente ou a loja forem renomeados |
| `codigoRetirada` | Código de 6 caracteres, único |
| `revisao` | Incrementado a cada mudança (controle de concorrência) |

**`AlteracaoAgendamento`** — histórico: `autorTipo`, `autorNome`, `motivo`, estado `anterior` e `atual` (JSON) e quando cada lado viu o aviso (`vistoClienteEm`, `vistoParceiroEm`).

### Interação

- **`Avaliacao`** — `nota` (1–5), `comentario`, `fotoUrl`; `agendamentoId` único (uma avaliação por atendimento); `bloqueado` oculta do público.
- **`Favorito`** — par único `usuarioId` + `lojaId`.
- **`Denuncia`** — `tipo`, `motivo`, `nomeCliente` e `lojaNome` (cópias do momento da denúncia), `detalhes`, `anonima`, `status` (`pendente`, `em_analise`, `aguardando_defesa`, `contestada`, `rejeitada`, `procedente`), defesa da loja (`respostaLoja`, `anexosResposta`, `dataResposta`) e `parecerAdmin`. Pode apontar para loja, avaliação e/ou agendamento.
- **`Notificacao`** — avisos exibidos no painel do parceiro (`tipo`, `referenciaId` aponta o item que abre ao clicar).

### Infraestrutura

- **`NotificacaoFila`** (`notificacao_fila`) — fila de e-mails de agendamento. `chave_idempotencia` única impede avisos duplicados; `status` (`PENDENTE`, `PROCESSANDO`, `ENVIADO`, `FALHA`), `tentativas`, `limite_tentativas` (3), `proxima_tentativa_em`, `ultima_falha`, `worker_id`, `processando_ate`. `tipo` segue o enum `NotificacaoTipo` (nova solicitação, alterações, confirmação, finalização, cancelamentos, expiração e `LOJA_APROVADA`, o e-mail ao parceiro quando o admin aprova a loja).
- **`RegistroAuditoria`** — uma linha por ação: `perfil` (`cliente`, `parceiro`, `admin`, `anonimo`), `atorId`, `atorNome`, `acao`, `entidade`, `entidadeId`, `metodo`, `rota`, `status`, `sucesso`, `ip`, `userAgent`, `detalhes` (JSON sem dados sensíveis).

## Integridade do histórico

Estudo: o que acontece com o histórico quando cliente, parceiro ou loja mudam de nome.

| Registro | Como guarda os nomes | Se o nome mudar |
| --- | --- | --- |
| Agendamento | `nomeCliente`, `emailCliente`, `servicoNome`, `lojaNome` (cópias) + ids | Mostra o nome do momento da reserva |
| Alteração de agendamento | `autorNome` e estados `anterior`/`atual` em JSON | Não muda |
| Avaliação | `nomeCliente` (cópia) + `usuarioId` | A tela pública mostra o nome atual da conta (mascarado); a cópia vale se a conta for excluída |
| Denúncia | `nomeCliente`, `lojaNome` (cópias) + ids | Continua legível mesmo com a conta excluída |
| Notificação do painel e e-mails da fila | Texto/`payload` montados no momento | Não muda |
| Auditoria | `atorNome` (cópia) | Não muda |

Todos os vínculos são por id, então renomear nunca quebra uma ligação. O risco de perda de histórico é a **exclusão**: por isso o parceiro não pode excluir loja que já tem agendamentos (resposta 409). A exclusão pelo admin (loja ou parceiro) ainda apaga os registros ligados à loja; para preservar o histórico, prefira bloquear ou inativar.

## Exclusões

- Excluir cliente (admin) apaga endereços e favoritos (cascade) e desvincula agendamentos, avaliações e denúncias (`usuarioId = null`), que ficam no histórico.
- Excluir loja usa `utils/loja.js` (`deletarLojaComRelacionados`), que remove denúncias, avaliações, agendamentos e serviços nessa ordem e por fim a loja.
- Excluir parceiro (admin) exclui antes cada loja dele.
- Agendamentos não são excluídos pelo cliente nem pelo parceiro, só cancelados.

## Scripts de dados

| Comando | Faz |
| --- | --- |
| `npm run seed` | Cria lojas, serviços, avaliações, contas demo e agendamentos dos últimos 30 dias. Só cria o que falta |
| `npm run demo:pendente` | Volta a loja "Lava Rápido Novo Horizonte" para aguardando aprovação |
| `npm run demo:denuncias` | Volta as denúncias de exemplo ao estado inicial |
| `npm run demo:reset` | Os três acima |
| `node scripts/migrar-dados-sensiveis.js` | Criptografa dados antigos gravados em texto puro |
| `node scripts/adicionar-indices.js` | Cria índices auxiliares |
| `node scripts/database-admin.js` | Utilitários de manutenção do banco |
