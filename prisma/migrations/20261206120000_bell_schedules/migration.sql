-- Timetable, stage 1 (2026-12-06): each section's bell schedule per academic
-- year — period length, teaching days, the usual day and the days that run
-- differently, and their breaks. Additive only: three new tables, nothing
-- existing changes. Hand-written from `prisma migrate diff --from-empty`,
-- plus the CHECKs and the NULLS NOT DISTINCT unique indexes.

-- CreateTable
CREATE TABLE "BellSchedule" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "section" "SchoolSection",
    "periodMinutes" INTEGER NOT NULL DEFAULT 50,
    "teachingDays" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "BellSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BellScheduleDay" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "weekday" INTEGER,
    "startMinute" INTEGER NOT NULL,
    "periods" INTEGER NOT NULL,

    CONSTRAINT "BellScheduleDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BellScheduleBreak" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "dayId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "afterPeriod" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,

    CONSTRAINT "BellScheduleBreak_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BellSchedule_academicYearId_idx" ON "BellSchedule"("academicYearId");

-- CreateIndex
CREATE INDEX "BellSchedule_updatedById_idx" ON "BellSchedule"("updatedById");

-- One schedule per school, year and section. A TVET school's schedule has no
-- section, and Postgres treats NULLs as distinct by default, which would let
-- it have two: NULLS NOT DISTINCT makes them collide (as StaffAssignment's).
CREATE UNIQUE INDEX "BellSchedule_schoolId_academicYearId_section_key"
  ON "BellSchedule"("schoolId", "academicYearId", "section")
  NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "BellSchedule_id_schoolId_key" ON "BellSchedule"("id", "schoolId");

-- CreateIndex
CREATE INDEX "BellScheduleDay_schoolId_idx" ON "BellScheduleDay"("schoolId");

-- One usual day (weekday NULL) and one row per changed weekday, per schedule.
CREATE UNIQUE INDEX "BellScheduleDay_scheduleId_weekday_key"
  ON "BellScheduleDay"("scheduleId", "weekday")
  NULLS NOT DISTINCT;

-- CreateIndex
CREATE UNIQUE INDEX "BellScheduleDay_id_schoolId_key" ON "BellScheduleDay"("id", "schoolId");

-- CreateIndex
CREATE INDEX "BellScheduleBreak_schoolId_idx" ON "BellScheduleBreak"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "BellScheduleBreak_dayId_afterPeriod_key" ON "BellScheduleBreak"("dayId", "afterPeriod");

-- AddForeignKey
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellScheduleDay" ADD CONSTRAINT "BellScheduleDay_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellScheduleDay" ADD CONSTRAINT "BellScheduleDay_scheduleId_schoolId_fkey" FOREIGN KEY ("scheduleId", "schoolId") REFERENCES "BellSchedule"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellScheduleBreak" ADD CONSTRAINT "BellScheduleBreak_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BellScheduleBreak" ADD CONSTRAINT "BellScheduleBreak_dayId_schoolId_fkey" FOREIGN KEY ("dayId", "schoolId") REFERENCES "BellScheduleDay"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- The bounds `bellScheduleSchema` (lib/schemas/timetable.ts) also applies.
-- Nullness is stated outright, as a CHECK passes NULL. That a day ends by
-- 20:00 and a break falls between two periods need the other rows, so the
-- action checks those (`planProblems`, lib/bell-schedule.ts).
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_periodMinutes_range" CHECK (
  "periodMinutes" >= 15 AND "periodMinutes" <= 120
);

-- Monday 1 to Saturday 6, at least one day, no NULL element.
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_teachingDays_check" CHECK (
  "teachingDays" IS NOT NULL
  AND cardinality("teachingDays") >= 1
  AND array_position("teachingDays", NULL) IS NULL
  AND "teachingDays" <@ ARRAY[1, 2, 3, 4, 5, 6]
);

ALTER TABLE "BellScheduleDay" ADD CONSTRAINT "BellScheduleDay_weekday_range" CHECK (
  "weekday" IS NULL OR ("weekday" >= 1 AND "weekday" <= 6)
);

ALTER TABLE "BellScheduleDay" ADD CONSTRAINT "BellScheduleDay_startMinute_range" CHECK (
  "startMinute" >= 0 AND "startMinute" < 1440
);

ALTER TABLE "BellScheduleDay" ADD CONSTRAINT "BellScheduleDay_periods_range" CHECK (
  "periods" >= 1 AND "periods" <= 14
);

ALTER TABLE "BellScheduleBreak" ADD CONSTRAINT "BellScheduleBreak_afterPeriod_range" CHECK (
  "afterPeriod" >= 1 AND "afterPeriod" <= 13
);

ALTER TABLE "BellScheduleBreak" ADD CONSTRAINT "BellScheduleBreak_minutes_range" CHECK (
  "minutes" >= 5 AND "minutes" <= 180
);

ALTER TABLE "BellScheduleBreak" ADD CONSTRAINT "BellScheduleBreak_name_check" CHECK (
  length(btrim("name")) >= 1 AND length("name") <= 40
);
