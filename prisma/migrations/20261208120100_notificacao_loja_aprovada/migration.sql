-- E-mail ao parceiro quando o admin aprova a loja (mesma fila dos e-mails de agendamento).
ALTER TYPE "NotificacaoTipo" ADD VALUE IF NOT EXISTS 'LOJA_APROVADA';
