-- Studies: marks (decided with the user 2026-10-26). A mark sheet per class,
-- subject and term; on it any number of CATs and one exam, each with its own
-- maximum; one mark per student per test. Adds only: three new tables.
--
-- Written by hand from `prisma migrate diff --from-empty` (the database could
-- not be reached to diff against), plus the CHECKs and the partial unique
-- index below, which Prisma cannot express.

-- CreateEnum
CREATE TYPE "AssessmentKind" AS ENUM ('CAT', 'EXAM');

-- CreateTable
CREATE TABLE "MarkSheet" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "maxMarks" INTEGER NOT NULL,
    "catPercent" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarkSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "kind" "AssessmentKind" NOT NULL,
    "title" TEXT NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Mark" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "recordedById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Mark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarkSheet_schoolId_idx" ON "MarkSheet"("schoolId");

-- CreateIndex
CREATE INDEX "MarkSheet_classId_termId_idx" ON "MarkSheet"("classId", "termId");

-- CreateIndex
CREATE INDEX "MarkSheet_subjectId_idx" ON "MarkSheet"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "MarkSheet_classId_subjectId_termId_key" ON "MarkSheet"("classId", "subjectId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "MarkSheet_id_schoolId_key" ON "MarkSheet"("id", "schoolId");

-- CreateIndex
CREATE INDEX "Assessment_schoolId_idx" ON "Assessment"("schoolId");

-- CreateIndex
CREATE INDEX "Assessment_sheetId_idx" ON "Assessment"("sheetId");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_sheetId_title_key" ON "Assessment"("sheetId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_id_schoolId_key" ON "Assessment"("id", "schoolId");

-- CreateIndex
CREATE INDEX "Mark_schoolId_idx" ON "Mark"("schoolId");

-- CreateIndex
CREATE INDEX "Mark_studentId_idx" ON "Mark"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "Mark_assessmentId_studentId_key" ON "Mark"("assessmentId", "studentId");

-- AddForeignKey
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_termId_schoolId_fkey" FOREIGN KEY ("termId", "schoolId") REFERENCES "Term"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_sheetId_schoolId_fkey" FOREIGN KEY ("sheetId", "schoolId") REFERENCES "MarkSheet"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_assessmentId_schoolId_fkey" FOREIGN KEY ("assessmentId", "schoolId") REFERENCES "Assessment"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One exam per sheet; CATs may be many.
CREATE UNIQUE INDEX "Assessment_one_exam" ON "Assessment"("sheetId") WHERE "kind" = 'EXAM';

-- The ranges the schemas in lib/schemas/marks.ts use.
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_maxMarks_range"
  CHECK ("maxMarks" BETWEEN 1 AND 1000);
ALTER TABLE "MarkSheet" ADD CONSTRAINT "MarkSheet_catPercent_range"
  CHECK ("catPercent" BETWEEN 0 AND 100);
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_maxScore_range"
  CHECK ("maxScore" BETWEEN 1 AND 1000);
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_title_check"
  CHECK (length(trim("title")) > 0);
-- The top (the test's maximum) is checked by the action: a CHECK cannot read
-- another table.
ALTER TABLE "Mark" ADD CONSTRAINT "Mark_score_nonnegative"
  CHECK ("score" >= 0);
