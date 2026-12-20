-- TVET marks, Stage 2 (2026-12-09), part 2 of 2.
--
-- Adds only. A mark sheet's scheme (CAT/exam or TVET), copied onto each of
-- its tests so the database can keep a test's kind to its sheet's scheme;
-- every existing sheet and test is CAT_EXAM, as they were made. A learner's
-- re-assessment in a module, a school's pass lines per academic year, and a
-- TVET level's deliberation on the year's report note.

-- CreateEnum
CREATE TYPE "MarkScheme" AS ENUM ('CAT_EXAM', 'TVET');

CREATE TYPE "TvetDeliberation" AS ENUM ('PROMOTED_FIRST_SITTING', 'REASSESSMENT_REQUIRED', 'ADVISED_TO_REPEAT', 'DISMISSED', 'PROMOTED_AFTER_REASSESSMENT');

-- AlterTable
ALTER TABLE "MarkSheet" ADD COLUMN "scheme" "MarkScheme" NOT NULL DEFAULT 'CAT_EXAM';

ALTER TABLE "Assessment" ADD COLUMN "scheme" "MarkScheme" NOT NULL DEFAULT 'CAT_EXAM';

ALTER TABLE "YearReportNote" ADD COLUMN "deliberation" "TvetDeliberation";

-- A test's sheet now runs through the scheme: the old key goes, the new one
-- cascades deletes as before, and RESTRICT on update means a sheet's scheme
-- cannot change once it has a test.
CREATE UNIQUE INDEX "MarkSheet_id_schoolId_scheme_key" ON "MarkSheet"("id", "schoolId", "scheme");

ALTER TABLE "Assessment" DROP CONSTRAINT "Assessment_sheetId_schoolId_fkey";

ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_sheetId_schoolId_scheme_fkey" FOREIGN KEY ("sheetId", "schoolId", "scheme") REFERENCES "MarkSheet"("id", "schoolId", "scheme") ON DELETE CASCADE ON UPDATE RESTRICT;

-- CreateTable
CREATE TABLE "ModuleReassessment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "recordedById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleReassessment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TvetPassLine" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "complementaryPercent" INTEGER NOT NULL,
    "generalPercent" INTEGER NOT NULL,
    "specificPercent" INTEGER NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TvetPassLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ModuleReassessment_classId_subjectId_studentId_key" ON "ModuleReassessment"("classId", "subjectId", "studentId");
CREATE INDEX "ModuleReassessment_schoolId_idx" ON "ModuleReassessment"("schoolId");
CREATE INDEX "ModuleReassessment_subjectId_idx" ON "ModuleReassessment"("subjectId");
CREATE INDEX "ModuleReassessment_studentId_idx" ON "ModuleReassessment"("studentId");

CREATE UNIQUE INDEX "TvetPassLine_academicYearId_key" ON "TvetPassLine"("academicYearId");
CREATE INDEX "TvetPassLine_schoolId_idx" ON "TvetPassLine"("schoolId");

-- AddForeignKey
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ModuleReassessment" ADD CONSTRAINT "ModuleReassessment_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TvetPassLine" ADD CONSTRAINT "TvetPassLine_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TvetPassLine" ADD CONSTRAINT "TvetPassLine_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TvetPassLine" ADD CONSTRAINT "TvetPassLine_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- A test's kind belongs to its sheet's scheme.
ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_kind_fits_scheme"
  CHECK (
    ("scheme" = 'CAT_EXAM' AND "kind" IN ('CAT', 'EXAM'))
    OR ("scheme" = 'TVET' AND "kind" IN ('FORMATIVE', 'INTEGRATED', 'COMPREHENSIVE'))
  );

ALTER TABLE "ModuleReassessment"
  ADD CONSTRAINT "ModuleReassessment_percent_range"
  CHECK ("percent" BETWEEN 0 AND 100);

ALTER TABLE "TvetPassLine"
  ADD CONSTRAINT "TvetPassLine_percent_range"
  CHECK (
    "complementaryPercent" BETWEEN 1 AND 100
    AND "generalPercent" BETWEEN 1 AND 100
    AND "specificPercent" BETWEEN 1 AND 100
  );

-- A General Education decision or a TVET deliberation, never both.
ALTER TABLE "YearReportNote"
  ADD CONSTRAINT "YearReportNote_one_decision"
  CHECK ("decision" IS NULL OR "deliberation" IS NULL);
