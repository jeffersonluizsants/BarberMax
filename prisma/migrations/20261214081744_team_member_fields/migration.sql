-- Módulo A — Equipe e permissões
--
-- Alterações ADITIVAS e anuláveis em `professionals`: nenhum registro existente
-- é afetado. `cpf` é único mas aceita NULL (Postgres permite múltiplos NULL),
-- então barbeiros já cadastrados continuam válidos sem CPF.

ALTER TABLE "professionals"
  ADD COLUMN "cpf" VARCHAR(14),
  ADD COLUMN "phone" VARCHAR(20),
  ADD COLUMN "specialty" VARCHAR(120),
  ADD COLUMN "address" TEXT,
  ADD COLUMN "hire_date" DATE,
  ADD COLUMN "accepts_online_booking" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "commission_percent_bps" INTEGER NOT NULL DEFAULT 0;

-- CPF único quando informado.
CREATE UNIQUE INDEX "professionals_cpf_key" ON "professionals"("cpf");

-- Comissão em pontos-base: 0 a 10000 (0% a 100%).
ALTER TABLE "professionals"
  ADD CONSTRAINT "professionals_commission_range"
  CHECK ("commission_percent_bps" BETWEEN 0 AND 10000);

-- Índice para a listagem de equipe / agenda por profissional ativo.
CREATE INDEX IF NOT EXISTS "professionals_active_idx"
  ON "professionals" ("is_active", "display_name");
