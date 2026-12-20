-- Violations that come with a decision (2026-11-28): a violation may name one
-- of the school's decisions, on top of its points; recording it proposes that
-- decision (snapshotted on the record), and a decision taken for the record
-- answers it. Hand-written from `prisma migrate diff --from-empty`, plus the
-- CHECKs. Additive except one relaxation: a decision taken for a violation
-- may have no red line, so redLineAtDecision becomes nullable and its CHECK
-- is replaced (every existing decision still passes the new one).

-- AlterTable
ALTER TABLE "Violation" ADD COLUMN "decisionTypeId" TEXT,
ADD COLUMN "decisionTypeSchoolId" TEXT;

ALTER TABLE "DisciplineRecord" ADD COLUMN "proposedDecisionTypeId" TEXT,
ADD COLUMN "proposedDecisionTypeSchoolId" TEXT;

ALTER TABLE "DisciplineDecision" ADD COLUMN "disciplineRecordId" TEXT,
ADD COLUMN "disciplineRecordSchoolId" TEXT,
ALTER COLUMN "redLineAtDecision" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Violation_decisionTypeId_idx" ON "Violation"("decisionTypeId");

CREATE INDEX "DisciplineRecord_proposedDecisionTypeId_idx" ON "DisciplineRecord"("proposedDecisionTypeId");

CREATE INDEX "DisciplineDecision_disciplineRecordId_idx" ON "DisciplineDecision"("disciplineRecordId");

-- AddForeignKey
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_decisionTypeId_decisionTypeSchoolId_fkey" FOREIGN KEY ("decisionTypeId", "decisionTypeSchoolId") REFERENCES "DisciplineDecisionType"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_proposedDecisionTypeId_proposedDecisionTy_fkey" FOREIGN KEY ("proposedDecisionTypeId", "proposedDecisionTypeSchoolId") REFERENCES "DisciplineDecisionType"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_disciplineRecordId_disciplineRecordScho_fkey" FOREIGN KEY ("disciplineRecordId", "disciplineRecordSchoolId") REFERENCES "DisciplineRecord"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Each optional relation's own copy of the school: absent or equal to the
-- row's schoolId, and present exactly when the id is.
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_decisionTypeSchoolId_check"
  CHECK ("decisionTypeSchoolId" IS NULL OR "decisionTypeSchoolId" = "schoolId");
ALTER TABLE "Violation" ADD CONSTRAINT "Violation_decisionType_pair_check"
  CHECK (num_nulls("decisionTypeId", "decisionTypeSchoolId") IN (0, 2));

ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_proposedDecisionTypeSchoolId_check"
  CHECK ("proposedDecisionTypeSchoolId" IS NULL OR "proposedDecisionTypeSchoolId" = "schoolId");
ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_proposedDecisionType_pair_check"
  CHECK (num_nulls("proposedDecisionTypeId", "proposedDecisionTypeSchoolId") IN (0, 2));

ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_disciplineRecordSchoolId_check"
  CHECK ("disciplineRecordSchoolId" IS NULL OR "disciplineRecordSchoolId" = "schoolId");
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_disciplineRecord_pair_check"
  CHECK (num_nulls("disciplineRecordId", "disciplineRecordSchoolId") IN (0, 2));

-- A decision below the red line is taken under it, as before. One taken for
-- a violation needs no line: the line then is kept if the school had one.
ALTER TABLE "DisciplineDecision" DROP CONSTRAINT "DisciplineDecision_points_check";
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_points_check" CHECK (
  "pointsAtDecision" >= 0
  AND ("redLineAtDecision" IS NULL OR ("redLineAtDecision" >= 1 AND "redLineAtDecision" <= 39))
  AND (
    ("disciplineRecordId" IS NULL AND "redLineAtDecision" IS NOT NULL
      AND "pointsAtDecision" < "redLineAtDecision")
    OR "disciplineRecordId" IS NOT NULL
  )
);
