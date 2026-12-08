-- CNPJ passa a ser da loja: um parceiro pode ter várias lojas, cada uma com o seu CNPJ.
ALTER TABLE "Loja" ADD COLUMN "cnpj" TEXT;

-- Lojas que já existem herdam o CNPJ do parceiro, para não perder a informação.
UPDATE "Loja" AS l
SET "cnpj" = d."cnpj"
FROM "Dono" AS d
WHERE l."donoId" = d."id" AND d."cnpj" IS NOT NULL AND d."cnpj" <> '' AND l."cnpj" IS NULL;

CREATE INDEX "Loja_cnpj_idx" ON "Loja"("cnpj");
