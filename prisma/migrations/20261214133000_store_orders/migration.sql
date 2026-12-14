-- Módulos C e D — Loja de produtos, pedidos e reserva de estoque
--
-- Alterações ADITIVAS:
--  · products ganham vitrine independente do controle interno
--  · business_settings ganha TTL da reserva
--  · financial_transactions ganha vínculo único com pedido
--  · novas tabelas de pedido, itens e reservas

-- ── Enum de movimentação ────────────────────────────────────────────────────
ALTER TYPE "StockMovementType" ADD VALUE IF NOT EXISTS 'ORDER_OUT';

-- ── Configuração ────────────────────────────────────────────────────────────
ALTER TABLE "business_settings"
  ADD COLUMN "order_reservation_ttl_hours" INTEGER NOT NULL DEFAULT 48;

ALTER TABLE "business_settings"
  ADD CONSTRAINT "business_settings_order_ttl_range"
  CHECK ("order_reservation_ttl_hours" BETWEEN 1 AND 720);

-- ── Vitrine de produtos ─────────────────────────────────────────────────────
ALTER TABLE "products"
  ADD COLUMN "is_visible_in_store" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "store_description" TEXT;

-- ── Enums de pedido ─────────────────────────────────────────────────────────
CREATE TYPE "ProductOrderStatus" AS ENUM (
  'RECEIVED', 'AWAITING_CONFIRMATION', 'PREPARING', 'READY', 'DELIVERED', 'CANCELED'
);
CREATE TYPE "OrderPaymentStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE', 'REFUNDED');
CREATE TYPE "OrderFulfillment" AS ENUM ('PICKUP', 'WITH_APPOINTMENT', 'OTHER');
CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'RELEASED', 'CONSUMED', 'EXPIRED');

-- ── Pedidos ─────────────────────────────────────────────────────────────────
CREATE TABLE "product_orders" (
  "id" UUID NOT NULL,
  "number" SERIAL NOT NULL,
  "code" VARCHAR(16) NOT NULL,
  "customer_id" UUID NOT NULL,
  "status" "ProductOrderStatus" NOT NULL DEFAULT 'RECEIVED',
  "payment_status" "OrderPaymentStatus" NOT NULL DEFAULT 'PENDING',
  "fulfillment" "OrderFulfillment" NOT NULL DEFAULT 'PICKUP',
  "subtotal_cents" INTEGER NOT NULL,
  "total_cents" INTEGER NOT NULL,
  "notes" TEXT,
  "reservation_expires_at" TIMESTAMPTZ(3),
  "confirmed_at" TIMESTAMPTZ(3),
  "ready_at" TIMESTAMPTZ(3),
  "delivered_at" TIMESTAMPTZ(3),
  "canceled_at" TIMESTAMPTZ(3),
  "cancel_reason" VARCHAR(300),
  "paid_at" TIMESTAMPTZ(3),
  "payment_method" "PaymentMethod",
  "received_cents" INTEGER,
  "payment_confirmed_by_id" UUID,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_orders_totals_nonnegative"
    CHECK ("subtotal_cents" >= 0 AND "total_cents" >= 0)
);

CREATE UNIQUE INDEX "product_orders_number_key" ON "product_orders"("number");
CREATE UNIQUE INDEX "product_orders_code_key" ON "product_orders"("code");
CREATE INDEX "product_orders_status_created_at_idx"
  ON "product_orders"("status", "created_at");
CREATE INDEX "product_orders_payment_status_created_at_idx"
  ON "product_orders"("payment_status", "created_at");
CREATE INDEX "product_orders_customer_id_created_at_idx"
  ON "product_orders"("customer_id", "created_at");

ALTER TABLE "product_orders"
  ADD CONSTRAINT "product_orders_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Itens com snapshot ──────────────────────────────────────────────────────
CREATE TABLE "product_order_items" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "product_id" UUID,
  "product_name_snapshot" VARCHAR(140) NOT NULL,
  "sku_snapshot" VARCHAR(60) NOT NULL,
  "unit_price_cents" INTEGER NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "line_total_cents" INTEGER NOT NULL,
  CONSTRAINT "product_order_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_order_items_quantity_positive" CHECK ("quantity" > 0),
  CONSTRAINT "product_order_items_price_nonnegative"
    CHECK ("unit_price_cents" >= 0 AND "line_total_cents" >= 0)
);

CREATE INDEX "product_order_items_order_id_idx" ON "product_order_items"("order_id");
CREATE INDEX "product_order_items_product_id_idx" ON "product_order_items"("product_id");

ALTER TABLE "product_order_items"
  ADD CONSTRAINT "product_order_items_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "product_orders"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "product_order_items"
  ADD CONSTRAINT "product_order_items_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Reservas ────────────────────────────────────────────────────────────────
CREATE TABLE "stock_reservations" (
  "id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "status" "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "released_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_reservations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "stock_reservations_quantity_positive" CHECK ("quantity" > 0)
);

CREATE UNIQUE INDEX "stock_reservations_order_id_product_id_key"
  ON "stock_reservations"("order_id", "product_id");
CREATE INDEX "stock_reservations_status_expires_at_idx"
  ON "stock_reservations"("status", "expires_at");
CREATE INDEX "stock_reservations_product_id_status_idx"
  ON "stock_reservations"("product_id", "status");

ALTER TABLE "stock_reservations"
  ADD CONSTRAINT "stock_reservations_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "product_orders"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_reservations"
  ADD CONSTRAINT "stock_reservations_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Receita do pedido (uma por pedido) ──────────────────────────────────────
ALTER TABLE "financial_transactions" ADD COLUMN "order_id" UUID;

CREATE UNIQUE INDEX "financial_transactions_order_id_key"
  ON "financial_transactions"("order_id");

ALTER TABLE "financial_transactions"
  ADD CONSTRAINT "financial_transactions_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "product_orders"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
