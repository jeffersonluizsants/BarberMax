-- Migration: appointment occupancy (buffers no intervalo bloqueado)
--
-- Estratégia segura para tabela não vazia:
--   1. adiciona as colunas como NULLABLE
--   2. faz backfill a partir dos dados existentes
--   3. aplica NOT NULL
--   4. substitui a constraint EXCLUDE para considerar o intervalo ocupado
--      (que inclui os buffers de preparação/limpeza)

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Colunas (nullable no primeiro passo)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "appointments"
  ADD COLUMN "buffer_before_min" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "buffer_after_min"  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "occupied_start"    TIMESTAMPTZ(3),
  ADD COLUMN "occupied_end"      TIMESTAMPTZ(3);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill: sem buffers configurados, o intervalo ocupado é o próprio slot.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE "appointments"
SET "occupied_start" = "starts_at" - ("buffer_before_min" * INTERVAL '1 minute'),
    "occupied_end"   = "ends_at"   + ("buffer_after_min"  * INTERVAL '1 minute');

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Obrigatoriedade
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "appointments"
  ALTER COLUMN "occupied_start" SET NOT NULL,
  ALTER COLUMN "occupied_end"   SET NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Constraint anti-overbooking baseada no intervalo ocupado
--    (inclui buffers: impede que um atendimento "encoste" sem a pausa devida)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE "appointments" DROP CONSTRAINT IF EXISTS "appointments_no_overlap";

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_no_overlap"
  EXCLUDE USING gist (
    "professional_id" WITH =,
    tstzrange("occupied_start", "occupied_end", '[)') WITH &&
  )
  WHERE ("status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS'));

-- Ordem dos buffers e do intervalo ocupado.
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_buffers_nonnegative"
    CHECK ("buffer_before_min" >= 0 AND "buffer_after_min" >= 0),
  ADD CONSTRAINT "appointments_occupied_valid"
    CHECK ("occupied_end" > "occupied_start");

-- Índice para varredura de disponibilidade do dia.
CREATE INDEX IF NOT EXISTS "appointments_occupancy_idx"
  ON "appointments" ("professional_id", "occupied_start", "occupied_end")
  WHERE "status" IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS');
