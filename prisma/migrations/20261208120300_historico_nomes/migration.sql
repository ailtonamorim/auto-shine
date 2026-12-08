-- Histórico: guarda os nomes do momento do registro, para nada mudar ou sumir
-- quando cliente, parceiro ou loja forem renomeados (ou a conta excluída).
ALTER TABLE "Agendamento" ADD COLUMN "lojaNome" TEXT;
UPDATE "Agendamento" AS a SET "lojaNome" = l."nome" FROM "Loja" AS l WHERE a."lojaId" = l."id" AND a."lojaNome" IS NULL;

ALTER TABLE "Denuncia" ADD COLUMN "nomeCliente" TEXT;
ALTER TABLE "Denuncia" ADD COLUMN "lojaNome" TEXT;
UPDATE "Denuncia" AS d SET "nomeCliente" = u."nome" FROM "Usuario" AS u WHERE d."usuarioId" = u."id" AND d."nomeCliente" IS NULL;
UPDATE "Denuncia" AS d SET "lojaNome" = l."nome" FROM "Loja" AS l WHERE d."lojaId" = l."id" AND d."lojaNome" IS NULL;
