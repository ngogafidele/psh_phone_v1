-- Report cards, stage 2 (asked for by the user 2026-11-04): what a card says
-- in words. A term note per student, class and term (the class teacher's
-- remark, the head teacher's comment); a year note per student and class (the
-- end-of-year decision, the head teacher's comment). Whatever is left out, the
-- card keeps a ruled space to write by hand. Adds only: one enum, two tables.
--
-- Written by hand from `prisma migrate diff --from-config-datasource`, plus
-- the CHECKs at the end, which Prisma cannot express.

-- CreateEnum
CREATE TYPE "PromotionDecision" AS ENUM ('PROMOTED', 'NOT_PROMOTED');

-- CreateTable
CREATE TABLE "TermReportNote" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classTeacherRemark" TEXT,
    "headTeacherComment" TEXT,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TermReportNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "YearReportNote" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "decision" "PromotionDecision",
    "headTeacherComment" TEXT,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "YearReportNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TermReportNote_schoolId_idx" ON "TermReportNote"("schoolId");

-- CreateIndex
CREATE INDEX "TermReportNote_studentId_idx" ON "TermReportNote"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "TermReportNote_classId_termId_studentId_key" ON "TermReportNote"("classId", "termId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "TermReportNote_id_schoolId_key" ON "TermReportNote"("id", "schoolId");

-- CreateIndex
CREATE INDEX "YearReportNote_schoolId_idx" ON "YearReportNote"("schoolId");

-- CreateIndex
CREATE INDEX "YearReportNote_studentId_idx" ON "YearReportNote"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "YearReportNote_classId_studentId_key" ON "YearReportNote"("classId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "YearReportNote_id_schoolId_key" ON "YearReportNote"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_termId_schoolId_fkey" FOREIGN KEY ("termId", "schoolId") REFERENCES "Term"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearReportNote" ADD CONSTRAINT "YearReportNote_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearReportNote" ADD CONSTRAINT "YearReportNote_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearReportNote" ADD CONSTRAINT "YearReportNote_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "YearReportNote" ADD CONSTRAINT "YearReportNote_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Texts are stored trimmed and never blank (an empty field is NULL), and are
-- short enough to print on the card: at most 160 characters.
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_classTeacherRemark_length"
  CHECK ("classTeacherRemark" IS NULL OR char_length(btrim("classTeacherRemark")) BETWEEN 1 AND 160);
ALTER TABLE "TermReportNote" ADD CONSTRAINT "TermReportNote_headTeacherComment_length"
  CHECK ("headTeacherComment" IS NULL OR char_length(btrim("headTeacherComment")) BETWEEN 1 AND 160);
ALTER TABLE "YearReportNote" ADD CONSTRAINT "YearReportNote_headTeacherComment_length"
  CHECK ("headTeacherComment" IS NULL OR char_length(btrim("headTeacherComment")) BETWEEN 1 AND 160);
