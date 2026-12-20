-- Decisions below the red line (2026-11-28): each school's own list of
-- decisions, and the decisions taken for a student in a term. Hand-written
-- from `prisma migrate diff --from-empty`, plus the CHECKs.

-- CreateTable
CREATE TABLE "DisciplineDecisionType" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "expelsStudent" BOOLEAN NOT NULL DEFAULT false,
    "needsDates" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DisciplineDecisionType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisciplineDecision" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "decisionTypeId" TEXT NOT NULL,
    "pointsAtDecision" INTEGER NOT NULL,
    "redLineAtDecision" INTEGER NOT NULL,
    "expelledStudent" BOOLEAN NOT NULL,
    "statusBefore" "StudentStatus",
    "startsOn" TIMESTAMP(3),
    "endsOn" TIMESTAMP(3),
    "notes" TEXT,
    "decidedById" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "DisciplineDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DisciplineDecisionType_schoolId_idx" ON "DisciplineDecisionType"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineDecisionType_schoolId_name_key" ON "DisciplineDecisionType"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineDecisionType_id_schoolId_key" ON "DisciplineDecisionType"("id", "schoolId");

-- CreateIndex
CREATE INDEX "DisciplineDecision_schoolId_termId_idx" ON "DisciplineDecision"("schoolId", "termId");

-- CreateIndex
CREATE INDEX "DisciplineDecision_studentId_termId_idx" ON "DisciplineDecision"("studentId", "termId");

-- CreateIndex
CREATE INDEX "DisciplineDecision_decisionTypeId_idx" ON "DisciplineDecision"("decisionTypeId");

-- CreateIndex
CREATE INDEX "DisciplineDecision_decidedById_idx" ON "DisciplineDecision"("decidedById");

-- CreateIndex
CREATE INDEX "DisciplineDecision_deletedById_idx" ON "DisciplineDecision"("deletedById");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineDecision_id_schoolId_key" ON "DisciplineDecision"("id", "schoolId");


-- AddForeignKey
ALTER TABLE "DisciplineDecisionType" ADD CONSTRAINT "DisciplineDecisionType_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_termId_schoolId_fkey" FOREIGN KEY ("termId", "schoolId") REFERENCES "Term"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_decisionTypeId_schoolId_fkey" FOREIGN KEY ("decisionTypeId", "schoolId") REFERENCES "DisciplineDecisionType"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A decision is taken under the line: the points snapshotted are below the
-- line snapshotted, and the line is in the range DisciplineSetting allows.
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_points_check" CHECK (
  "redLineAtDecision" >= 1 AND "redLineAtDecision" <= 39
  AND "pointsAtDecision" >= 0 AND "pointsAtDecision" < "redLineAtDecision"
);

-- Dates come as a pair, the end not before the start.
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_dates_check" CHECK (
  ("startsOn" IS NULL AND "endsOn" IS NULL)
  OR ("startsOn" IS NOT NULL AND "endsOn" IS NOT NULL AND "endsOn" >= "startsOn")
);

-- Deleted softly: who and when, both set or both null.
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_deleted_check" CHECK (
  ("deletedAt" IS NULL AND "deletedById" IS NULL)
  OR ("deletedAt" IS NOT NULL AND "deletedById" IS NOT NULL)
);

-- The status to give back is kept exactly when the decision expelled, and is
-- never Expelled itself (an expelled student cannot be expelled again).
ALTER TABLE "DisciplineDecision" ADD CONSTRAINT "DisciplineDecision_statusBefore_check" CHECK (
  ("expelledStudent" AND "statusBefore" IS NOT NULL AND "statusBefore" <> 'EXPELLED')
  OR (NOT "expelledStudent" AND "statusBefore" IS NULL)
);

-- A decision type's name is not blank.
ALTER TABLE "DisciplineDecisionType" ADD CONSTRAINT "DisciplineDecisionType_name_check" CHECK (
  length(btrim("name")) > 0
);
