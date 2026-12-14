-- Módulo E — pontuação configurável para serviços cobertos pela assinatura.
-- Padrão 0: evita recompensa duplicada para um serviço que não gerou receita.

ALTER TABLE "loyalty_programs"
  ADD COLUMN "subscription_service_points" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "loyalty_programs"
  ADD CONSTRAINT "loyalty_programs_subscription_points_nonnegative"
  CHECK ("subscription_service_points" >= 0);
