-- The SMS wallet: schools request SMS, a System Monitor approves them, and
-- every message is charged against the approved total.
--
-- Written by hand. The generated version adds "creditsCharged" as NOT NULL
-- with no value, which fails on a populated table. Existing messages are
-- given 0: they were sent before the wallet existed and were charged nothing,
-- so no school starts with a debt. The default is then dropped, so every new
-- message must state its own charge.

-- CreateEnum
CREATE TYPE "SmsCreditRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable: backfill through a temporary default.
ALTER TABLE "SmsMessage" ADD COLUMN "creditsCharged" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "SmsMessage" ALTER COLUMN "creditsCharged" DROP DEFAULT;

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_creditsCharged_check"
  CHECK ("creditsCharged" >= 0);

-- CreateTable
CREATE TABLE "SmsCreditRequest" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "requestedQuantity" INTEGER NOT NULL,
    "note" TEXT,
    "status" "SmsCreditRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "approvedQuantity" INTEGER,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsCreditRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsCreditRequest_schoolId_status_idx" ON "SmsCreditRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "SmsCreditRequest_status_createdAt_idx" ON "SmsCreditRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "SmsCreditRequest_requestedById_idx" ON "SmsCreditRequest"("requestedById");

-- CreateIndex
CREATE INDEX "SmsCreditRequest_decidedById_idx" ON "SmsCreditRequest"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "SmsCreditRequest_id_schoolId_key" ON "SmsCreditRequest"("id", "schoolId");

-- One open request per school, so a double submit cannot become two grants.
-- Not expressible in the Prisma schema.
CREATE UNIQUE INDEX "SmsCreditRequest_one_pending_per_school"
  ON "SmsCreditRequest"("schoolId") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A request asks for something.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_requestedQuantity_check"
  CHECK ("requestedQuantity" > 0);

-- The wallet trusts approvedQuantity, so it exists exactly when approved.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_approvedQuantity_check"
  CHECK (
    ("status" = 'APPROVED' AND "approvedQuantity" > 0)
    OR ("status" <> 'APPROVED' AND "approvedQuantity" IS NULL)
  );

-- A decision always says who made it and when; a pending request has neither.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_decision_check"
  CHECK (
    ("status" = 'PENDING' AND "decidedById" IS NULL AND "decidedAt" IS NULL)
    OR ("status" <> 'PENDING' AND "decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL)
  );
