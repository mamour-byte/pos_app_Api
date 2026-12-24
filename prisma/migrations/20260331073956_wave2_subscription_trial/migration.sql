-- AlterEnum
ALTER TYPE "SubscriptionPlan" ADD VALUE 'trial';

-- DropIndex
DROP INDEX "subscription_user_active_unique";

-- CreateIndex
CREATE INDEX "Subscription_userId_status_idx" ON "Subscription"("userId", "status");

-- CreateIndex
CREATE INDEX "Subscription_companyId_endDate_idx" ON "Subscription"("companyId", "endDate");
