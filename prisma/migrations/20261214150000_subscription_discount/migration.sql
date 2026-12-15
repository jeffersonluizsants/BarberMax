-- Fecha lacunas: duração real do plano na renovação e desconto de assinatura
-- aplicado a produtos selecionados no pedido.

ALTER TABLE "customer_subscriptions"
  ADD COLUMN "duration_days_snapshot" INTEGER NOT NULL DEFAULT 30;

ALTER TABLE "customer_subscriptions"
  ADD CONSTRAINT "customer_subscriptions_duration_positive"
  CHECK ("duration_days_snapshot" BETWEEN 1 AND 366);

ALTER TABLE "products"
  ADD COLUMN "subscription_discount_eligible" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "product_orders"
  ADD COLUMN "discount_cents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "subscription_id" UUID;

ALTER TABLE "product_orders"
  ADD CONSTRAINT "product_orders_discount_range"
  CHECK ("discount_cents" >= 0 AND "discount_cents" <= "subtotal_cents");

ALTER TABLE "product_orders"
  ADD CONSTRAINT "product_orders_total_consistent"
  CHECK ("total_cents" = "subtotal_cents" - "discount_cents");

CREATE INDEX "product_orders_subscription_id_idx"
  ON "product_orders"("subscription_id");

ALTER TABLE "product_orders"
  ADD CONSTRAINT "product_orders_subscription_id_fkey"
  FOREIGN KEY ("subscription_id") REFERENCES "customer_subscriptions"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
