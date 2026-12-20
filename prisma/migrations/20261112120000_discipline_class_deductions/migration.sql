-- A violation recorded for a whole class at once (2026-11-12). Additive: one
-- new table naming the class, who and when, and two nullable columns linking
-- each student's record to it. No existing row is changed.

-- CreateTable
CREATE TABLE "DisciplineClassDeduction" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisciplineClassDeduction_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "DisciplineRecord" ADD COLUMN "classDeductionId" TEXT,
ADD COLUMN "classDeductionSchoolId" TEXT;

-- CreateIndex
CREATE INDEX "DisciplineClassDeduction_schoolId_idx" ON "DisciplineClassDeduction"("schoolId");

-- CreateIndex
CREATE INDEX "DisciplineClassDeduction_classId_idx" ON "DisciplineClassDeduction"("classId");

-- CreateIndex
CREATE INDEX "DisciplineClassDeduction_recordedById_idx" ON "DisciplineClassDeduction"("recordedById");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineClassDeduction_id_schoolId_key" ON "DisciplineClassDeduction"("id", "schoolId");

-- CreateIndex
CREATE INDEX "DisciplineRecord_classDeductionId_idx" ON "DisciplineRecord"("classDeductionId");

-- AddForeignKey
ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_classDeductionId_classDeductionSchoolId_fkey" FOREIGN KEY ("classDeductionId", "classDeductionSchoolId") REFERENCES "DisciplineClassDeduction"("id", "schoolId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineClassDeduction" ADD CONSTRAINT "DisciplineClassDeduction_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineClassDeduction" ADD CONSTRAINT "DisciplineClassDeduction_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineClassDeduction" ADD CONSTRAINT "DisciplineClassDeduction_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- The link's own copy of the school is the record's school, or both are
-- absent. Without this a row with an id and no copy would slip past the
-- foreign key (MATCH SIMPLE skips NULLs), as SmsMessage_student_school_check.
ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_classDeduction_school_check" CHECK (
  ("classDeductionId" IS NULL AND "classDeductionSchoolId" IS NULL)
  OR ("classDeductionId" IS NOT NULL AND "classDeductionSchoolId" = "schoolId")
);
