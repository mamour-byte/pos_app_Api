-- Migration: add_solo_business_plans
-- PostgreSQL exige que ADD VALUE soit dans une transaction séparée avant usage

-- Étape 1 : ajouter les nouvelles valeurs (cette instruction est auto-committée hors transaction)
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'solo_monthly';
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'solo_yearly';
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'business_monthly';
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'business_quarterly';
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'business_yearly';
