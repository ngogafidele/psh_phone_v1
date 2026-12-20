-- Budgets in the System Monitor's finances (decided with the user 2026-11-16):
-- a budget for every four-month period of the school year (Sep-Dec, Jan-Apr,
-- May-Aug), planning costs and revenue by category, compared with the actual
-- figures category by category; always editable, every change kept.
--
-- Adds only: three enums, a category on costs and payments (existing rows
-- become OTHER through the default), and two tables. Actual figures stay
-- derived in lib/finance.ts.
--
-- Generated with `prisma migrate diff --from-config-datasource`, plus the
-- CHECKs at the end.
-- CreateEnum
CREATE TYPE "FinanceCategory" AS ENUM ('HOSTING', 'SMS', 'SALARIES', 'MARKETING', 'TRANSPORT', 'EQUIPMENT', 'SUBSCRIPTIONS', 'OTHER');

-- CreateEnum
CREATE TYPE "BudgetLineKind" AS ENUM ('COST', 'REVENUE');

-- CreateEnum
CREATE TYPE "BudgetChangeAction" AS ENUM ('CREATED', 'UPDATED', 'REMOVED');

-- AlterTable
ALTER TABLE "SystemCost" ADD COLUMN     "category" "FinanceCategory" NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "SystemRevenue" ADD COLUMN     "category" "FinanceCategory" NOT NULL DEFAULT 'OTHER';

-- CreateTable
CREATE TABLE "SystemBudgetLine" (
    "id" TEXT NOT NULL,
    "startYear" INTEGER NOT NULL,
    "part" INTEGER NOT NULL,
    "kind" "BudgetLineKind" NOT NULL,
    "category" "FinanceCategory" NOT NULL,
    "description" TEXT,
    "amount" INTEGER NOT NULL,
    "schoolId" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemBudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemBudgetLineChange" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "action" "BudgetChangeAction" NOT NULL,
    "category" "FinanceCategory" NOT NULL,
    "description" TEXT,
    "amount" INTEGER NOT NULL,
    "schoolId" TEXT,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemBudgetLineChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SystemBudgetLine_startYear_part_deletedAt_idx" ON "SystemBudgetLine"("startYear", "part", "deletedAt");

-- CreateIndex
CREATE INDEX "SystemBudgetLineChange_lineId_changedAt_idx" ON "SystemBudgetLineChange"("lineId", "changedAt");

-- AddForeignKey
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLineChange" ADD CONSTRAINT "SystemBudgetLineChange_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "SystemBudgetLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLineChange" ADD CONSTRAINT "SystemBudgetLineChange_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemBudgetLineChange" ADD CONSTRAINT "SystemBudgetLineChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- A period is a school year and one of its three four-month parts.
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_period_check"
  CHECK ("part" BETWEEN 1 AND 3 AND "startYear" BETWEEN 2000 AND 2100);

-- Whole Rwandan francs, never nothing or negative.
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "SystemBudgetLineChange" ADD CONSTRAINT "SystemBudgetLineChange_amount_positive" CHECK ("amount" > 0);

-- Words beside the category are optional, but never blank, and short.
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_description_check"
  CHECK ("description" IS NULL OR (length(trim("description")) > 0 AND length("description") <= 80));

-- Only expected revenue names a school.
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_school_check"
  CHECK ("kind" = 'REVENUE' OR "schoolId" IS NULL);

-- Removed means both who and when, or neither.
ALTER TABLE "SystemBudgetLine" ADD CONSTRAINT "SystemBudgetLine_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
