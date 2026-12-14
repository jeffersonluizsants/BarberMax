-- Módulo E — Assinaturas mensais
--
-- Aditivo. Planos, assinaturas, uso por atendimento e mensalidades.
-- Snapshots no contrato preservam o histórico quando o plano for editado.

CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'OVERDUE', 'EXPIRED', 'CANCELED');
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'REFUNDED');

-- ── Planos ──────────────────────────────────────────────────────────────────
CREATE TABLE "subscription_plans" (
  "id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" TEXT,
  "price_cents" INTEGER NOT NULL,
  "included_services" INTEGER NOT NULL,
  "duration_days" INTEGER NOT NULL DEFAULT 30,
  "product_discount_percent_bps" INTEGER NOT NULL DEFAULT 0,
  "priority_booking" BOOLEAN NOT NULL DEFAULT true,
  "benefits" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(3),
  CONSTRAINT "subscription_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_plans_price_positive" CHECK ("price_cents" > 0),
  CONSTRAINT "subscription_plans_included_positive" CHECK ("included_services" > 0),
  CONSTRAINT "subscription_plans_duration_positive" CHECK ("duration_days" BETWEEN 1 AND 366),
  CONSTRAINT "subscription_plans_discount_range"
    CHECK ("product_discount_percent_bps" BETWEEN 0 AND 10000)
);

CREATE INDEX "subscription_plans_is_active_sort_order_idx"
  ON "subscription_plans"("is_active", "sort_order");

CREATE TABLE "subscription_plan_services" (
  "plan_id" UUID NOT NULL,
  "service_id" UUID NOT NULL,
  CONSTRAINT "subscription_plan_services_pkey" PRIMARY KEY ("plan_id", "service_id")
);

CREATE INDEX "subscription_plan_services_service_id_idx"
  ON "subscription_plan_services"("service_id");

ALTER TABLE "subscription_plan_services"
  ADD CONSTRAINT "subscription_plan_services_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_plan_services"
  ADD CONSTRAINT "subscription_plan_services_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Assinaturas ─────────────────────────────────────────────────────────────
CREATE TABLE "customer_subscriptions" (
  "id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "plan_id" UUID,
  "plan_name_snapshot" VARCHAR(120) NOT NULL,
  "price_cents_snapshot" INTEGER NOT NULL,
  "included_services_snapshot" INTEGER NOT NULL,
  "product_discount_percent_bps_snapshot" INTEGER NOT NULL DEFAULT 0,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
  "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "current_period_start" DATE NOT NULL,
  "current_period_end" DATE NOT NULL,
  "auto_renew" BOOLEAN NOT NULL DEFAULT true,
  "canceled_at" TIMESTAMPTZ(3),
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "customer_subscriptions_period_valid"
    CHECK ("current_period_end" >= "current_period_start")
);

CREATE INDEX "customer_subscriptions_customer_id_status_idx"
  ON "customer_subscriptions"("customer_id", "status");
CREATE INDEX "customer_subscriptions_status_current_period_end_idx"
  ON "customer_subscriptions"("status", "current_period_end");

-- Um cliente não pode ter duas assinaturas vigentes ao mesmo tempo.
CREATE UNIQUE INDEX "customer_subscriptions_one_active_per_customer"
  ON "customer_subscriptions"("customer_id")
  WHERE "status" IN ('PENDING', 'ACTIVE', 'OVERDUE');

ALTER TABLE "customer_subscriptions"
  ADD CONSTRAINT "customer_subscriptions_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "customer_subscriptions"
  ADD CONSTRAINT "customer_subscriptions_plan_id_fkey"
  FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Uso por atendimento ─────────────────────────────────────────────────────
CREATE TABLE "subscription_usages" (
  "id" UUID NOT NULL,
  "subscription_id" UUID NOT NULL,
  "appointment_id" UUID NOT NULL,
  "period_start" DATE NOT NULL,
  "used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_usages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "subscription_usages_appointment_id_key"
  ON "subscription_usages"("appointment_id");
CREATE INDEX "subscription_usages_subscription_id_period_start_idx"
  ON "subscription_usages"("subscription_id", "period_start");

ALTER TABLE "subscription_usages"
  ADD CONSTRAINT "subscription_usages_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "customer_subscriptions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "subscription_usages"
  ADD CONSTRAINT "subscription_usages_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Mensalidades ────────────────────────────────────────────────────────────
CREATE TABLE "subscription_payments" (
  "id" UUID NOT NULL,
  "subscription_id" UUID NOT NULL,
  "period_start" DATE NOT NULL,
  "period_end" DATE NOT NULL,
  "amount_cents" INTEGER NOT NULL,
  "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'PENDING',
  "due_date" DATE NOT NULL,
  "paid_at" TIMESTAMPTZ(3),
  "method" "PaymentMethod",
  "confirmed_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "subscription_payments_amount_positive" CHECK ("amount_cents" > 0)
);

CREATE UNIQUE INDEX "subscription_payments_subscription_id_period_start_key"
  ON "subscription_payments"("subscription_id", "period_start");
CREATE INDEX "subscription_payments_status_due_date_idx"
  ON "subscription_payments"("status", "due_date");

ALTER TABLE "subscription_payments"
  ADD CONSTRAINT "subscription_payments_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "customer_subscriptions"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ── Vínculos ────────────────────────────────────────────────────────────────
ALTER TABLE "appointments" ADD COLUMN "covered_by_subscription_id" UUID;
CREATE INDEX "appointments_covered_by_subscription_id_idx"
  ON "appointments"("covered_by_subscription_id");
ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_covered_by_subscription_id_fkey"
  FOREIGN KEY ("covered_by_subscription_id") REFERENCES "customer_subscriptions"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_transactions" ADD COLUMN "subscription_payment_id" UUID;
CREATE UNIQUE INDEX "financial_transactions_subscription_payment_id_key"
  ON "financial_transactions"("subscription_payment_id");
ALTER TABLE "financial_transactions"
  ADD CONSTRAINT "financial_transactions_subscription_payment_id_fkey"
  FOREIGN KEY ("subscription_payment_id") REFERENCES "subscription_payments"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
