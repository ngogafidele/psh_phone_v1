-- TVET: a shared module's own teacher in each trade (2026-12-15).
--
-- Adds an optional trade to SubjectTeacher. A row with no trade is the
-- module's teacher in every trade that has none of its own, which is what
-- every existing row already means, so no row changes.

-- AlterTable
ALTER TABLE "SubjectTeacher" ADD COLUMN "tradeId" TEXT,
ADD COLUMN "tradeSchoolId" TEXT;

CREATE INDEX "SubjectTeacher_tradeId_idx" ON "SubjectTeacher"("tradeId");

-- CASCADE, not SET NULL as on classes and modules: a row that lost its trade
-- would become the module's teacher in every trade, and could enter marks there.
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_tradeId_tradeSchoolId_fkey" FOREIGN KEY ("tradeId", "tradeSchoolId") REFERENCES "Trade"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- The copy of the school id is present exactly when the trade is, and equal
-- to schoolId.
ALTER TABLE "SubjectTeacher"
  ADD CONSTRAINT "SubjectTeacher_trade_same_school"
  CHECK ("tradeSchoolId" IS NULL OR "tradeSchoolId" = "schoolId");

ALTER TABLE "SubjectTeacher"
  ADD CONSTRAINT "SubjectTeacher_trade_pair"
  CHECK (num_nulls("tradeId", "tradeSchoolId") IN (0, 2));

-- One current teacher per subject, year and trade, "no trade" counting as one
-- trade. Same name as before, so the action's message still matches.
DROP INDEX "SubjectTeacher_one_current";

CREATE UNIQUE INDEX "SubjectTeacher_one_current"
  ON "SubjectTeacher" ("subjectId", "academicYearId", "tradeId")
  NULLS NOT DISTINCT
  WHERE "isActive";
