# 08 — Testes

Os testes usam o executor nativo do Node (`node --test`), sem dependências extras. Ficam em `tests/`.

## Como rodar

Rode só o arquivo da área que você mexeu:

```bash
npm run test:agenda        # e os demais da tabela abaixo
```

A suíte completa (`npm test`) fica para antes de um commit grande ou de publicar.

Os testes com PostgreSQL real são opcionais e só rodam com `AGENDA_TEST_DATABASE_URL` apontando para um **banco de teste descartável** (eles nunca leem o `.env`):

```bash
AGENDA_TEST_DATABASE_URL="postgresql://.../autoshine_test" npm run test:agenda:postgres
AGENDA_TEST_DATABASE_URL="postgresql://.../autoshine_test" npm run test:notificacoes:postgres
```

Sem a variável, eles aparecem como `skipped`.

## O que cada arquivo cobre

| Arquivo | Comando | Cobre |
| --- | --- | --- |
| `agenda.test.js` | `test:agenda` | Cálculo de vagas: sobreposição, capacidade simultânea, fechamento, bloqueios, dias da semana |
| `agenda-postgres.test.js` | `test:agenda:postgres` | Migração e reserva concorrente no PostgreSQL real |
| `agendamento-snapshot.test.js` | `test:agendamentos` | Cópia do serviço na reserva: preço em centavos, duração, valores inválidos |
| `cancelamento-status.test.js` | `test:regras` | Prazo de 2 h no fuso de Brasília, transições de status, exceções com justificativa |
| `expiracao-agendamentos.test.js` | `test:expiracao` | Expiração de pendentes no horário, virada de data, avisos |
| `notificacoes.test.js` | `test:notificacoes` | Quem recebe cada aviso, idempotência, novas tentativas da fila |
| `notificacoes-postgres.test.js` | `test:notificacoes:postgres` | Aviso gravado na mesma transação da alteração |
| `recuperacao-senha.test.js` | `test:senha` | Pedido e troca de senha, links inválidos ou vencidos, política de senha |
| `verificacao-email.test.js` | `test:email` | Confirmação de e-mail, reenvio, contas pendentes |
| `fluxo-email.test.js` | `test:fluxo-email` | Validação de endereço de e-mail no formulário |
| `sessao-por-perfil.test.js` | `test:sessao` | Um cookie por papel; cliente e parceiro logados no mesmo navegador |
| `reinicio-servidor.test.js` | `test:reinicio` | Tokens anteriores ao reinício são recusados |
| `moderacao-imagem.test.js` | `test:moderacao` | Sightengine: aprovação, bloqueio por categoria, falha do serviço |
| `auditoria.test.js` | `test:auditoria` | Nome das ações, mascaramento, IP real, retenção |
| `popups.test.js` | `test:popups` | Mensagens de sucesso/erro do site e escape de HTML |
| `serializers.test.js` | `node --test tests/serializers.test.js` | Remoção de campos sensíveis e máscaras de CPF/CNPJ |
| `crypto-rotation.test.js` | `node --test tests/crypto-rotation.test.js` | Rotação de chaves de criptografia |
| `health.test.js` | `node --test tests/health.test.js` | Classificação de saúde das lojas |

`tests/helpers/dom-feedback.js` simula o DOM para testar os scripts do site sem navegador.

## Escrevendo testes

- Graças à injeção de dependência, os services recebem repositórios falsos: crie objetos com os métodos usados e passe no construtor.
- Para tempo, as rotinas aceitam um `clock` (função que devolve a data atual).
- Não use o banco do `.env` em testes.

## Verificação estática

`npm run check` (`scripts/check.js`) confere a sintaxe dos arquivos JavaScript e se as páginas HTML e os scripts que elas carregam existem.
