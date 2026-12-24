-- Migration: migrate_plan_data
-- Migre les données existantes et reconstruit l'enum sans monthly/quarterly/yearly

-- 1. Migrer les données existantes vers les nouveaux plans
UPDATE "Subscription" SET plan = 'business_monthly'   WHERE plan = 'monthly';
UPDATE "Subscription" SET plan = 'business_quarterly' WHERE plan = 'quarterly';
UPDATE "Subscription" SET plan = 'business_yearly'    WHERE plan = 'yearly';

-- 2. Reconstruire l'enum sans les anciennes valeurs
ALTER TABLE "Subscription" ADD COLUMN "plan_tmp" TEXT;
UPDATE "Subscription" SET "plan_tmp" = plan::TEXT;
ALTER TABLE "Subscription" DROP COLUMN "plan";

DROP TYPE "SubscriptionPlan";
CREATE TYPE "SubscriptionPlan" AS ENUM (
  'trial',
  'solo_monthly',
  'solo_yearly',
  'business_monthly',
  'business_quarterly',
  'business_yearly'
);

ALTER TABLE "Subscription" ADD COLUMN "plan" "SubscriptionPlan" NOT NULL DEFAULT 'trial';
UPDATE "Subscription" SET "plan" = "plan_tmp"::"SubscriptionPlan";
ALTER TABLE "Subscription" DROP COLUMN "plan_tmp";
