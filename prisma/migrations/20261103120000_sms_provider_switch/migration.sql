-- Pindo as a second SMS provider (decided with the user 2026-11-03): each
-- message records the driver it went through, and a System Monitor chooses
-- the provider for new messages. See context/pindo-api.md.
--
-- Generated with `prisma migrate diff`, plus the backfill and the CHECK.

-- CreateEnum
CREATE TYPE "SmsProviderKind" AS ENUM ('LOG', 'SWIFTQOM', 'PINDO');

-- AlterTable: added nullable, backfilled, then made required. Before today
-- SwiftQom was the only real provider, and only it ever returned an id; a
-- message without one went through the log driver or was never sent.
ALTER TABLE "SmsMessage" ADD COLUMN "provider" "SmsProviderKind";

UPDATE "SmsMessage"
SET "provider" = CASE
  WHEN "providerMessageId" IS NOT NULL THEN 'SWIFTQOM'::"SmsProviderKind"
  ELSE 'LOG'::"SmsProviderKind"
END;

ALTER TABLE "SmsMessage" ALTER COLUMN "provider" SET NOT NULL;

-- CreateTable
CREATE TABLE "SmsProviderSetting" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" "SmsProviderKind" NOT NULL,
    "changedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsProviderSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsMessage_provider_providerMessageId_idx" ON "SmsMessage"("provider", "providerMessageId");

-- AddForeignKey
ALTER TABLE "SmsProviderSetting" ADD CONSTRAINT "SmsProviderSetting_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One row at most: the setting is system-wide.
ALTER TABLE "SmsProviderSetting" ADD CONSTRAINT "SmsProviderSetting_single_row" CHECK ("id" = 1);
