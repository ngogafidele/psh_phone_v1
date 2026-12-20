-- TVET trades and modules, Stage 1 (2026-12-09).
--
-- Adds only: a school-owned Trade table, an optional trade on classes and on
-- subjects (modules), and a module's kind and RTB credits. No existing row
-- changes: every new column is nullable and starts empty, so General
-- Education schools, and TVET schools that do not use trades, read as before.
--
-- The two Subject unique indexes keep their names but gain tradeId, so a
-- module may share a name or code with another trade's module at its level.
-- NULLS NOT DISTINCT keeps "no trade" acting as one trade, so existing
-- subjects stay exactly as unique as they were.

-- CreateEnum
CREATE TYPE "ModuleKind" AS ENUM ('COMPLEMENTARY', 'GENERAL', 'SPECIFIC');

-- CreateTable
CREATE TABLE "Trade" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "code" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trade_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Trade_schoolId_name_key" ON "Trade"("schoolId", "name");
CREATE UNIQUE INDEX "Trade_schoolId_code_key" ON "Trade"("schoolId", "code");
CREATE UNIQUE INDEX "Trade_id_schoolId_key" ON "Trade"("id", "schoolId");
CREATE INDEX "Trade_schoolId_idx" ON "Trade"("schoolId");

ALTER TABLE "Trade" ADD CONSTRAINT "Trade_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "PhysicalClass" ADD COLUMN "tradeId" TEXT,
ADD COLUMN "tradeSchoolId" TEXT;

ALTER TABLE "Subject" ADD COLUMN "tradeId" TEXT,
ADD COLUMN "tradeSchoolId" TEXT,
ADD COLUMN "kind" "ModuleKind",
ADD COLUMN "credits" INTEGER;

CREATE INDEX "PhysicalClass_tradeId_idx" ON "PhysicalClass"("tradeId");
CREATE INDEX "Subject_tradeId_idx" ON "Subject"("tradeId");

-- SET NULL clears only the two trade columns, never schoolId, because the
-- relation runs through the copy column.
ALTER TABLE "PhysicalClass" ADD CONSTRAINT "PhysicalClass_tradeId_tradeSchoolId_fkey" FOREIGN KEY ("tradeId", "tradeSchoolId") REFERENCES "Trade"("id", "schoolId") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Subject" ADD CONSTRAINT "Subject_tradeId_tradeSchoolId_fkey" FOREIGN KEY ("tradeId", "tradeSchoolId") REFERENCES "Trade"("id", "schoolId") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- The copy of the school id is either absent, or equal to schoolId, and is
-- present exactly when the trade is.
ALTER TABLE "PhysicalClass"
  ADD CONSTRAINT "PhysicalClass_trade_same_school"
  CHECK ("tradeSchoolId" IS NULL OR "tradeSchoolId" = "schoolId");

ALTER TABLE "PhysicalClass"
  ADD CONSTRAINT "PhysicalClass_trade_pair"
  CHECK (num_nulls("tradeId", "tradeSchoolId") IN (0, 2));

ALTER TABLE "Subject"
  ADD CONSTRAINT "Subject_trade_same_school"
  CHECK ("tradeSchoolId" IS NULL OR "tradeSchoolId" = "schoolId");

ALTER TABLE "Subject"
  ADD CONSTRAINT "Subject_trade_pair"
  CHECK (num_nulls("tradeId", "tradeSchoolId") IN (0, 2));

-- Only TVET levels (TVET_LEVELS in lib/academic-levels.ts) have trades, and
-- only their modules have a kind or credits.
ALTER TABLE "PhysicalClass"
  ADD CONSTRAINT "PhysicalClass_trade_tvet_level"
  CHECK ("tradeId" IS NULL OR "level" IN ('Level 3', 'Level 4', 'Level 5'));

ALTER TABLE "Subject"
  ADD CONSTRAINT "Subject_module_tvet_level"
  CHECK (
    ("tradeId" IS NULL AND "kind" IS NULL AND "credits" IS NULL)
    OR "level" IN ('Level 3', 'Level 4', 'Level 5')
  );

-- A complementary module is shared by every trade at its level.
ALTER TABLE "Subject"
  ADD CONSTRAINT "Subject_complementary_shared"
  CHECK ("kind" IS DISTINCT FROM 'COMPLEMENTARY' OR "tradeId" IS NULL);

-- A module's weight is its credits times 10. maxMarks is 1-1000, so credits
-- are 1-100.
ALTER TABLE "Subject"
  ADD CONSTRAINT "Subject_credits_weight"
  CHECK ("credits" IS NULL OR ("credits" BETWEEN 1 AND 100 AND "maxMarks" = "credits" * 10));

-- Names and codes: unique within a level and trade, "no trade" counting as
-- one trade. Same names as before, so the actions' messages still match.
DROP INDEX "Subject_schoolId_level_name_key";

CREATE UNIQUE INDEX "Subject_schoolId_level_name_key"
  ON "Subject" ("schoolId", "level", "tradeId", "name")
  NULLS NOT DISTINCT;

DROP INDEX "Subject_schoolId_level_code_key";

CREATE UNIQUE INDEX "Subject_schoolId_level_code_key"
  ON "Subject" ("schoolId", "level", "tradeId", "code")
  NULLS NOT DISTINCT
  WHERE "code" IS NOT NULL;
