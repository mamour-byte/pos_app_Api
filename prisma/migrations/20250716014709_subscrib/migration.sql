/*
  Warnings:

  - You are about to drop the `_CompanyToSubscription` table. If the table is not empty, all the data it contains will be lost.
  - Added the required column `companyId` to the `Subscription` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "_CompanyToSubscription" DROP CONSTRAINT "_CompanyToSubscription_A_fkey";

-- DropForeignKey
ALTER TABLE "_CompanyToSubscription" DROP CONSTRAINT "_CompanyToSubscription_B_fkey";

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "companyId" TEXT NOT NULL;

-- DropTable
DROP TABLE "_CompanyToSubscription";

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
