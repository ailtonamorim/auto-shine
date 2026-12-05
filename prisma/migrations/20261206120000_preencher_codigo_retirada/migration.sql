-- Agendamentos criados enquanto o código de retirada estava desativado ficaram sem código.
-- Gera um código único de 6 caracteres (0-9, A-F) para cada um.
DO $$
DECLARE
  registro RECORD;
  novo TEXT;
BEGIN
  FOR registro IN SELECT "id" FROM "Agendamento" WHERE "codigoRetirada" IS NULL LOOP
    LOOP
      novo := upper(substr(md5(random()::text || clock_timestamp()::text || registro."id"::text), 1, 6));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM "Agendamento" WHERE "codigoRetirada" = novo);
    END LOOP;
    UPDATE "Agendamento" SET "codigoRetirada" = novo WHERE "id" = registro."id";
  END LOOP;
END $$;
