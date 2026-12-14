-- Módulo B — Fidelidade por pontos e cartão de 10 serviços
--
-- Alterações ADITIVAS. Nenhum registro existente é perdido:
--  · customers ganham cache da carteira (verdade fica no ledger)
--  · services ganham pontuação opcional por serviço
--  · appointments ganham vínculo opcional com um benefício do cartão

-- ── Enums ────────────────────────────────────────────────────────────────────
CREATE TYPE "LoyaltyTransactionKind" AS ENUM ('EARN', 'REDEEM', 'REVERSAL', 'ADJUST', 'EXPIRE');
CREATE TYPE "LoyaltySourceType" AS ENUM ('APPOINTMENT', 'PRODUCT_ORDER', 'REDEMPTION', 'MANUAL');
CREATE TYPE "LoyaltyRewardKind" AS ENUM ('DISCOUNT', 'FREE_SERVICE', 'PRODUCT', 'KIT', 'CUSTOM');
CREATE TYPE "LoyaltyRedemptionStatus" AS ENUM ('PENDING', 'DELIVERED', 'CANCELED');
CREATE TYPE "StampRewardStatus" AS ENUM ('AVAILABLE', 'USED', 'CANCELED');

-- ── Carteira do cliente (cache) ──────────────────────────────────────────────
ALTER TABLE "customers"
  ADD COLUMN "loyalty_points" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "loyalty_points_earned" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "loyalty_points_redeemed" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "customers"
  ADD CONSTRAINT "customers_loyalty_points_nonnegative"
  CHECK ("loyalty_points" >= 0 AND "loyalty_points_earned" >= 0 AND "loyalty_points_redeemed" >= 0);

-- ── Pontuação por serviço ────────────────────────────────────────────────────
ALTER TABLE "services" ADD COLUMN "loyalty_points_override" INTEGER;

-- ── Programa (singleton) ─────────────────────────────────────────────────────
CREATE TABLE "loyalty_programs" (
  "id" VARCHAR(20) NOT NULL DEFAULT '1',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "points_per_service" INTEGER NOT NULL DEFAULT 10,
  "product_points_per_ten_reais" INTEGER NOT NULL DEFAULT 1,
  "stamp_goal" INTEGER NOT NULL DEFAULT 10,
  "stamp_reward_label" VARCHAR(120) NOT NULL DEFAULT 'Corte grátis',
  "stamp_reward_service_id" UUID,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loyalty_programs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loyalty_programs_points_nonnegative"
    CHECK ("points_per_service" >= 0 AND "product_points_per_ten_reais" >= 0),
  CONSTRAINT "loyalty_programs_stamp_goal_range" CHECK ("stamp_goal" BETWEEN 1 AND 100)
);

ALTER TABLE "loyalty_programs"
  ADD CONSTRAINT "loyalty_programs_stamp_reward_service_id_fkey"
  FOREIGN KEY ("stamp_reward_service_id") REFERENCES "services"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Ledger de pontos ─────────────────────────────────────────────────────────
CREATE TABLE "loyalty_transactions" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "kind" "LoyaltyTransactionKind" NOT NULL,
  "points" INTEGER NOT NULL,
  "source_type" "LoyaltySourceType" NOT NULL,
  "source_id" UUID,
  "description" VARCHAR(240),
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "loyalty_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loyalty_transactions_points_nonzero" CHECK ("points" <> 0)
);

-- Idempotência: o mesmo fato não gera os mesmos pontos duas vezes.
CREATE UNIQUE INDEX "loyalty_transactions_source_type_source_id_kind_key"
  ON "loyalty_transactions"("source_type", "source_id", "kind");
CREATE INDEX "loyalty_transactions_customer_id_created_at_idx"
  ON "loyalty_transactions"("customer_id", "created_at");

ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_transactions"
  ADD CONSTRAINT "loyalty_transactions_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Catálogo de recompensas ──────────────────────────────────────────────────
CREATE TABLE "loyalty_rewards" (
  "id" UUID NOT NULL,
  "name" VARCHAR(140) NOT NULL,
  "description" TEXT,
  "cost_points" INTEGER NOT NULL,
  "kind" "LoyaltyRewardKind" NOT NULL DEFAULT 'CUSTOM',
  "value_cents" INTEGER,
  "service_id" UUID,
  "product_id" UUID,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "loyalty_rewards_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "loyalty_rewards_cost_positive" CHECK ("cost_points" > 0)
);

CREATE INDEX "loyalty_rewards_is_active_sort_order_idx"
  ON "loyalty_rewards"("is_active", "sort_order");

ALTER TABLE "loyalty_rewards"
  ADD CONSTRAINT "loyalty_rewards_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "loyalty_rewards"
  ADD CONSTRAINT "loyalty_rewards_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Resgates ─────────────────────────────────────────────────────────────────
CREATE TABLE "loyalty_redemptions" (
  "id" UUID NOT NULL,
  "code" VARCHAR(16) NOT NULL,
  "customer_id" UUID NOT NULL,
  "reward_id" UUID NOT NULL,
  "points_cost" INTEGER NOT NULL,
  "status" "LoyaltyRedemptionStatus" NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "requested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "delivered_at" TIMESTAMPTZ(3),
  "delivered_by_id" UUID,
  "canceled_at" TIMESTAMPTZ(3),
  "cancel_reason" VARCHAR(300),
  CONSTRAINT "loyalty_redemptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "loyalty_redemptions_code_key" ON "loyalty_redemptions"("code");
CREATE INDEX "loyalty_redemptions_customer_id_status_idx"
  ON "loyalty_redemptions"("customer_id", "status");
CREATE INDEX "loyalty_redemptions_status_requested_at_idx"
  ON "loyalty_redemptions"("status", "requested_at");

ALTER TABLE "loyalty_redemptions"
  ADD CONSTRAINT "loyalty_redemptions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loyalty_redemptions"
  ADD CONSTRAINT "loyalty_redemptions_reward_id_fkey"
  FOREIGN KEY ("reward_id") REFERENCES "loyalty_rewards"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "loyalty_redemptions"
  ADD CONSTRAINT "loyalty_redemptions_delivered_by_id_fkey"
  FOREIGN KEY ("delivered_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Selos por atendimento ────────────────────────────────────────────────────
CREATE TABLE "service_stamps" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "appointment_id" UUID NOT NULL,
  "cycle_number" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_stamps_pkey" PRIMARY KEY ("id")
);

-- Um selo por atendimento: impede contabilizar duas vezes.
CREATE UNIQUE INDEX "service_stamps_appointment_id_key"
  ON "service_stamps"("appointment_id");
CREATE INDEX "service_stamps_customer_id_cycle_number_idx"
  ON "service_stamps"("customer_id", "cycle_number");

ALTER TABLE "service_stamps"
  ADD CONSTRAINT "service_stamps_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_stamps"
  ADD CONSTRAINT "service_stamps_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Prêmios do cartão ────────────────────────────────────────────────────────
CREATE TABLE "stamp_rewards" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "cycle_number" INTEGER NOT NULL,
  "label" VARCHAR(120) NOT NULL,
  "status" "StampRewardStatus" NOT NULL DEFAULT 'AVAILABLE',
  "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "used_at" TIMESTAMPTZ(3),
  "used_by_id" UUID,
  "notes" VARCHAR(300),
  CONSTRAINT "stamp_rewards_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stamp_rewards_customer_id_cycle_number_key"
  ON "stamp_rewards"("customer_id", "cycle_number");
CREATE INDEX "stamp_rewards_customer_id_status_idx"
  ON "stamp_rewards"("customer_id", "status");

ALTER TABLE "stamp_rewards"
  ADD CONSTRAINT "stamp_rewards_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stamp_rewards"
  ADD CONSTRAINT "stamp_rewards_used_by_id_fkey"
  FOREIGN KEY ("used_by_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Vínculo do benefício usado no atendimento ────────────────────────────────
ALTER TABLE "appointments" ADD COLUMN "used_stamp_reward_id" UUID;

CREATE UNIQUE INDEX "appointments_used_stamp_reward_id_key"
  ON "appointments"("used_stamp_reward_id");

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_used_stamp_reward_id_fkey"
  FOREIGN KEY ("used_stamp_reward_id") REFERENCES "stamp_rewards"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
