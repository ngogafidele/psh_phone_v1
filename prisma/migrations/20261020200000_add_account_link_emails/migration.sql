-- Account-link emails (stage 3): an outbox of the emails that carry account
-- links, one row per email. Additive only: a new enum and table.
--
-- The email's body is not stored: it carries the link, which must never sit in
-- the database readably. Hand-written from `prisma migrate diff`, plus CHECKs.

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "AccountLinkEmail" (
    "id" TEXT NOT NULL,
    "accountLinkId" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'PENDING',
    "providerMessageId" TEXT,
    "failureReason" TEXT,
    "requestedById" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountLinkEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountLinkEmail_accountLinkId_idx" ON "AccountLinkEmail"("accountLinkId");

-- CreateIndex
CREATE INDEX "AccountLinkEmail_requestedById_idx" ON "AccountLinkEmail"("requestedById");

-- AddForeignKey
ALTER TABLE "AccountLinkEmail" ADD CONSTRAINT "AccountLinkEmail_accountLinkId_fkey" FOREIGN KEY ("accountLinkId") REFERENCES "AccountLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountLinkEmail" ADD CONSTRAINT "AccountLinkEmail_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- An accepted email has Resend's id and when it was accepted.
ALTER TABLE "AccountLinkEmail" ADD CONSTRAINT "AccountLinkEmail_sent_check"
  CHECK ("status" <> 'SENT' OR ("providerMessageId" IS NOT NULL AND "sentAt" IS NOT NULL));

-- A failed email says why.
ALTER TABLE "AccountLinkEmail" ADD CONSTRAINT "AccountLinkEmail_failed_check"
  CHECK ("status" <> 'FAILED' OR "failureReason" IS NOT NULL);
