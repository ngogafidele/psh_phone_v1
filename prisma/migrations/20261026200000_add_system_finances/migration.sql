-- System finances (decided with the user 2026-10-26): Prime Systems Hub's own
-- costs (one-time, monthly or yearly) and revenue (optionally from a school),
-- for System Monitors. Adds only: one enum and two tables. Grouping into the
-- school year's four-month periods is derived in lib/finance.ts.
--
-- Generated with `prisma migrate diff`, plus the CHECKs at the end.

-- CreateEnum
CREATE TYPE "CostFrequency" AS ENUM ('ONE_TIME', 'MONTHLY', 'YEARLY');

-- CreateTable
CREATE TABLE "SystemCost" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "frequency" "CostFrequency" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemCost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemRevenue" (
    "id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "receivedOn" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "schoolId" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemRevenue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SystemCost_deletedAt_idx" ON "SystemCost"("deletedAt");

-- CreateIndex
CREATE INDEX "SystemRevenue_deletedAt_idx" ON "SystemRevenue"("deletedAt");

-- CreateIndex
CREATE INDEX "SystemRevenue_schoolId_idx" ON "SystemRevenue"("schoolId");

-- AddForeignKey
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Whole Rwandan francs, never nothing or negative.
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_name_check" CHECK (length(trim("name")) > 0);
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_description_check" CHECK (length(trim("description")) > 0);

-- A one-time cost is paid on one day; a recurring one ends no earlier than it starts.
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_end_check"
  CHECK (("frequency" = 'ONE_TIME' AND "endDate" IS NULL)
      OR ("frequency" <> 'ONE_TIME' AND ("endDate" IS NULL OR "endDate" >= "startDate")));

-- Removed means both who and when, or neither.
ALTER TABLE "SystemCost" ADD CONSTRAINT "SystemCost_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
ALTER TABLE "SystemRevenue" ADD CONSTRAINT "SystemRevenue_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
