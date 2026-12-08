-- Confirmação de e-mail por código de 6 dígitos: conta as tentativas erradas.
ALTER TABLE "Usuario" ADD COLUMN "emailVerificacaoTentativas" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Dono" ADD COLUMN "emailVerificacaoTentativas" INTEGER NOT NULL DEFAULT 0;

-- Links de confirmação enviados antes desta versão deixam de valer: a conta pede um novo código.
UPDATE "Usuario" SET "emailVerificacaoToken" = NULL, "emailVerificacaoExpiraEm" = NULL, "emailVerificacaoEnviadaEm" = NULL WHERE "emailVerificadoEm" IS NULL;
UPDATE "Dono" SET "emailVerificacaoToken" = NULL, "emailVerificacaoExpiraEm" = NULL, "emailVerificacaoEnviadaEm" = NULL WHERE "emailVerificadoEm" IS NULL;
