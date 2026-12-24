-- AlterTable: ajout de updatedAt avec valeur par défaut pour les lignes existantes
ALTER TABLE "Product" ADD COLUMN "updatedAt" TIMESTAMP(3);
UPDATE "Product" SET "updatedAt" = "createdAt" WHERE "updatedAt" IS NULL;
ALTER TABLE "Product" ALTER COLUMN "updatedAt" SET NOT NULL;
