-- Studies: the teacher of each subject at its level, per academic year
-- (decided with the user 2026-10-25: one teacher for the whole level, optional,
-- chosen from the teaching staff). Adds only: one new table.

-- CreateTable
CREATE TABLE "SubjectTeacher" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "staffMemberId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "assignedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubjectTeacher_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubjectTeacher_schoolId_idx" ON "SubjectTeacher"("schoolId");

-- CreateIndex
CREATE INDEX "SubjectTeacher_subjectId_academicYearId_idx" ON "SubjectTeacher"("subjectId", "academicYearId");

-- CreateIndex
CREATE INDEX "SubjectTeacher_staffMemberId_idx" ON "SubjectTeacher"("staffMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectTeacher_id_schoolId_key" ON "SubjectTeacher"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_staffMemberId_schoolId_fkey" FOREIGN KEY ("staffMemberId", "schoolId") REFERENCES "StaffMember"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One current teacher per subject per academic year. Ended rows are history
-- and may be many.
CREATE UNIQUE INDEX "SubjectTeacher_one_current" ON "SubjectTeacher"("subjectId", "academicYearId") WHERE "isActive";

-- A row is current exactly while it has no end.
ALTER TABLE "SubjectTeacher" ADD CONSTRAINT "SubjectTeacher_ended_check"
  CHECK ("isActive" = ("endedAt" IS NULL));
