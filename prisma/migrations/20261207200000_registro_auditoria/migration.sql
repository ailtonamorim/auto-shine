-- Trilha de auditoria das ações de clientes, parceiros e admin.
CREATE TABLE "RegistroAuditoria" (
    "id" SERIAL NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "perfil" TEXT NOT NULL,
    "ator_id" INTEGER,
    "ator_nome" TEXT,
    "acao" TEXT NOT NULL,
    "entidade" TEXT,
    "entidade_id" INTEGER,
    "metodo" TEXT NOT NULL,
    "rota" TEXT NOT NULL,
    "status" INTEGER NOT NULL,
    "sucesso" BOOLEAN NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,
    "detalhes" JSONB,
    CONSTRAINT "RegistroAuditoria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RegistroAuditoria_created_at_idx" ON "RegistroAuditoria"("created_at");
CREATE INDEX "RegistroAuditoria_perfil_ator_id_created_at_idx" ON "RegistroAuditoria"("perfil", "ator_id", "created_at");
