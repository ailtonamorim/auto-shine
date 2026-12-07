# 05 — Regras de negócio

As regras ficam nos services e em `src/utils/agendamento-regras.js`, `agenda.js` e `agenda-tempo.js`. Datas e horas da agenda são sempre do fuso `America/Sao_Paulo`.

## Agendamentos

### Estados

```mermaid
stateDiagram-v2
    [*] --> pendente: cliente reserva
    pendente --> confirmado: parceiro confirma
    pendente --> expirado: horário chegou sem confirmação
    pendente --> cancelado: cliente, parceiro ou admin
    confirmado --> finalizado: parceiro digita o código de retirada
    confirmado --> cancelado: cliente, parceiro ou admin
    confirmado --> pendente: cliente reagenda
    finalizado --> [*]
    cancelado --> [*]
    expirado --> [*]
```

- Só `pendente` pode virar `confirmado`; só `confirmado` pode virar `finalizado`. Outras transições são recusadas com `TRANSICAO_INVALIDA`.
- `finalizado`, `cancelado` e `expirado` são finais: nada mais muda.
- Cancelar exige motivo. Agendamentos nunca são apagados pelo cliente ou parceiro.

### Reserva

1. O cliente só vê horários com vaga, calculados em `utils/agenda.js` a partir de:
   - `agendaDias` (0 = domingo … 6 = sábado) e `agendaHorarios` da loja;
   - `agendaBloqueios` (datas ou horários fechados);
   - `capacidadeSimultanea`: quantos agendamentos ativos (`pendente` ou `confirmado`) podem se sobrepor;
   - a duração do serviço: ele precisa terminar até `agendaFechamento`.
2. A gravação acontece com a loja travada (`SELECT ... FOR UPDATE`) e confere a vaga de novo, então dois clientes não ficam com a mesma última vaga.
3. Só lojas aprovadas, desbloqueadas, ativas e de parceiro desbloqueado recebem reservas.
4. O agendamento guarda uma cópia do serviço (`servicoNome`, `precoCentavos`, `duracaoMinutos`). Se a tela mandar `servicoEsperado` e o serviço tiver mudado, a reserva é recusada com `SERVICO_ALTERADO` para o cliente conferir o novo preço.
5. O pagamento é feito na loja; o cliente só escolhe a forma (`formaPagamento`).

### Prazos

- O cliente altera, reagenda ou cancela até **2 horas antes** (`AGENDAMENTO_ANTECEDENCIA_MINUTOS`, padrão 120).
- Depois disso, só o parceiro ou o admin mudam o agendamento, com justificativa registrada no histórico.
- Um reagendamento feito pelo cliente volta o pedido para `pendente`, e a loja precisa confirmar de novo.
- Um pedido `pendente` cujo horário chegou é marcado como `expirado` pela rotina de expiração (a cada 30 s), com o motivo "Prazo de confirmação encerrado".

### Histórico e concorrência

- Toda mudança grava uma linha em `AlteracaoAgendamento` com autor, motivo e os estados antes e depois. A outra parte vê o aviso até marcá-lo como lido.
- Cada mudança incrementa `revisao`. A tela envia a revisão que conhece; se outra pessoa mudou o agendamento nesse meio-tempo, a API responde 409 `REVISAO_DESATUALIZADA`.

### Código de retirada

- Gerado na reserva (6 caracteres, único), mas **só aparece para o cliente depois da confirmação** e enquanto o agendamento está confirmado.
- O parceiro nunca vê o código: ele o digita na retirada (`POST /api/agendamentos/dono/retirada`) e o sistema finaliza o agendamento da loja dele que tiver esse código.
- A rota tem limite de tentativas para impedir adivinhação.

### Avisos

| Evento | Quem recebe e-mail |
| --- | --- |
| Nova solicitação | Loja (pedido) e cliente (recibo) |
| Cliente altera, reagenda ou cancela | Loja |
| Loja altera, confirma, finaliza ou cancela | Cliente |
| Admin altera | Cliente e loja |
| Expiração automática | Cliente e loja |

O parceiro também recebe uma `Notificacao` no painel, que abre direto o item. Definir a duração de uma reserva antiga não gera aviso.

## Lojas

- Loja criada por parceiro começa com `statusAprovacao = "pendente"` e não aparece ao público até o admin aprovar.
- O admin pode bloquear (some do público até desbloquear) ou inativar por 30 dias (`inativoAte`), sem perder dados.
- O horário de fechamento precisa ser posterior a todos os horários de início.
- O preço "A partir de" na lista é o serviço mais barato da loja; o filtro de preço e a ordenação "Mais baratos" usam esse valor.

### Saúde operacional

Calculada em `utils/health.js` para lojas aprovadas, com dados dos últimos 30 dias, ao iniciar o servidor e diariamente às 02:00.

| Situação | Resultado |
| --- | --- |
| Taxa de cancelamento ≥ 15% | Crítica |
| Nota média < 4,0 | Crítica |
| Mais de 14 dias sem atendimento finalizado | Crítica |
| 7 a 14 dias sem atendimento finalizado | Alerta |
| Nota média entre 4,0 e 4,2 | Alerta |
| Nenhuma das anteriores | Saudável |

Os motivos ficam em `healthReasons` e aparecem no painel admin.

## Avaliações

- Só quem tem um agendamento **finalizado** na loja pode avaliar.
- Uma avaliação por cliente por loja (409 se tentar de novo).
- Nota de 1 a 5; comentário com pelo menos 8 caracteres; foto opcional (PNG, JPG ou WEBP até 2 MB, moderada).
- O admin pode editar, bloquear (some do público, fica no painel) ou excluir.

## Favoritos

Um par cliente + loja único. Favoritar de novo não duplica.

## Denúncias

- O cliente denuncia uma **loja** (motivos de uma lista fixa, como "Preço diferente do anunciado"), uma **avaliação** ou um **agendamento**.
- O parceiro é notificado e pode enviar uma defesa de 20 a 5.000 caracteres, com anexos PNG, JPG ou PDF (validados pelo conteúdo). A denúncia passa a `contestada`.
- Status: `pendente` → `em_analise` / `aguardando_defesa` → `contestada` → `procedente` ou `rejeitada`.
- Concluir (`procedente` ou `rejeitada`) exige parecer do admin com pelo menos 10 caracteres.
- `procedente` bloqueia a loja. Denúncia concluída não aceita nova defesa.

## Contas

- Cliente e parceiro confirmam o e-mail pelo link (24 h) antes de recuperar a senha.
- A recuperação de senha responde a mesma mensagem exista ou não a conta, para não revelar quem está cadastrado. O link vale 1 hora e só uma vez.
- O admin pode bloquear (até desbloquear) ou suspender por 30 dias (reativação automática no fim do prazo ou antecipada pelo painel). Bloqueio e suspensão encerram as sessões da conta na hora.
- Cliente Google: o login cria ou vincula o `Usuario` pelo `googleId`.

## Dashboard do admin

- GMV reservado, receita estimada e ticket médio somam reservas **não canceladas**; não são pagamentos recebidos.
- A receita estimada aplica `PLATFORM_COMMISSION_RATE_PERCENT` (padrão 10%) ao GMV.
- Pendências: lojas aguardando aprovação, denúncias abertas e agendamentos antigos sem resposta.
