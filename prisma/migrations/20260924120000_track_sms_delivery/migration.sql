-- SMS delivery tracking, from SwiftQom's Get SMS Status endpoint.
--
-- Additive only: a new enum value and three nullable columns, so existing rows
-- are untouched. Existing SENT rows stay SENT — "accepted by the provider",
-- which is all that was ever known about them.
--
-- ADD VALUE is safe inside the migration transaction because nothing below
-- uses the new value.

-- AlterEnum
ALTER TYPE "SmsStatus" ADD VALUE 'DELIVERED' BEFORE 'FAILED';

-- AlterTable
ALTER TABLE "SmsMessage" ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "providerStatus" TEXT,
ADD COLUMN     "statusCheckedAt" TIMESTAMP(3);
