-- Timetable, stage 2 (2026-12-06): class timetables. Additive: one new table,
-- one new nullable column on Subject, one new unique index on PhysicalClass,
-- and the btree_gist extension for the teacher-clash constraint. Hand-written
-- from `prisma migrate diff --from-empty`, plus the CHECKs and the exclusion
-- constraint, which Prisma cannot express.

-- btree_gist lets a GiST exclusion constraint compare text ids with `=`
-- beside a time range with `&&`. Trusted on Neon; available on PostgreSQL 18.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- AlterTable: the weekly target the Timetable counts against. Optional.
ALTER TABLE "Subject" ADD COLUMN "periodsPerWeek" INTEGER;

ALTER TABLE "Subject" ADD CONSTRAINT "Subject_periodsPerWeek_range" CHECK (
  "periodsPerWeek" IS NULL OR ("periodsPerWeek" >= 1 AND "periodsPerWeek" <= 40)
);

-- The target of TimetableEntry's class key, which carries the class's year.
CREATE UNIQUE INDEX "PhysicalClass_id_academicYearId_schoolId_key" ON "PhysicalClass"("id", "academicYearId", "schoolId");

-- CreateTable
CREATE TABLE "TimetableEntry" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "period" INTEGER NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "subjectId" TEXT NOT NULL,
    "staffMemberId" TEXT,
    "staffSchoolId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "TimetableEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimetableEntry_schoolId_idx" ON "TimetableEntry"("schoolId");

-- CreateIndex
CREATE INDEX "TimetableEntry_academicYearId_idx" ON "TimetableEntry"("academicYearId");

-- CreateIndex
CREATE INDEX "TimetableEntry_subjectId_idx" ON "TimetableEntry"("subjectId");

-- CreateIndex
CREATE INDEX "TimetableEntry_staffMemberId_idx" ON "TimetableEntry"("staffMemberId");

-- CreateIndex
CREATE INDEX "TimetableEntry_createdById_idx" ON "TimetableEntry"("createdById");

-- CreateIndex
CREATE INDEX "TimetableEntry_updatedById_idx" ON "TimetableEntry"("updatedById");

-- One lesson per class, weekday and period.
CREATE UNIQUE INDEX "TimetableEntry_classId_weekday_period_key" ON "TimetableEntry"("classId", "weekday", "period");

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_classId_academicYearId_schoolId_fkey" FOREIGN KEY ("classId", "academicYearId", "schoolId") REFERENCES "PhysicalClass"("id", "academicYearId", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_staffMemberId_staffSchoolId_fkey" FOREIGN KEY ("staffMemberId", "staffSchoolId") REFERENCES "StaffMember"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The teacher's copy of the school id: both set or both NULL, and the row's
-- own school when set — as StaffAssignment's subjectSchoolId.
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_staff_pair" CHECK (
  num_nulls("staffMemberId", "staffSchoolId") IN (0, 2)
);

ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_staff_same_school" CHECK (
  "staffSchoolId" IS NULL OR "staffSchoolId" = "schoolId"
);

ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_weekday_range" CHECK (
  "weekday" >= 1 AND "weekday" <= 6
);

ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_period_range" CHECK (
  "period" >= 1 AND "period" <= 14
);

ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_time_range" CHECK (
  "startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440
);

-- No teacher in two places at once: the same teacher, year and weekday, with
-- overlapping times ([start, end), so a lesson ending at 08:40 and one
-- starting then do not clash). Lessons with no teacher are left out.
-- DEFERRABLE INITIALLY IMMEDIATE: checked at the end of each statement rather
-- than row by row, so moving every lesson of a bell schedule in one UPDATE
-- is judged on where the lessons end up, not on the order rows are visited.
ALTER TABLE "TimetableEntry" ADD CONSTRAINT "TimetableEntry_no_teacher_clash"
  EXCLUDE USING gist (
    "staffMemberId" WITH =,
    "academicYearId" WITH =,
    "weekday" WITH =,
    int4range("startMinute", "endMinute") WITH &&
  )
  WHERE ("staffMemberId" IS NOT NULL)
  DEFERRABLE INITIALLY IMMEDIATE;
