-- CreateEnum
CREATE TYPE "StaffPosition" AS ENUM ('HEAD_TEACHER', 'DEPUTY_HEAD', 'TEACHER', 'ADMINISTRATOR', 'BURSAR', 'LIBRARIAN', 'COUNSELLOR', 'SUPPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'VOLUNTEER');

-- CreateEnum
CREATE TYPE "StaffStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'RETIRED');

-- CreateEnum
CREATE TYPE "StaffAssignmentRole" AS ENUM ('CLASS_TEACHER', 'SUBJECT_TEACHER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "StaffAttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT', 'EXCUSED', 'ON_LEAVE');

-- CreateEnum
CREATE TYPE "LeaveType" AS ENUM ('ANNUAL', 'SICK', 'MATERNITY', 'PATERNITY', 'COMPASSIONATE', 'STUDY', 'UNPAID', 'OTHER');

-- CreateEnum
CREATE TYPE "LeaveStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "StaffMember" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT,
    "lastName" TEXT NOT NULL,
    "gender" "Gender" NOT NULL,
    "dateOfBirth" TIMESTAMP(3),
    "email" TEXT,
    "phone" TEXT,
    "position" "StaffPosition" NOT NULL,
    "employmentType" "EmploymentType" NOT NULL,
    "status" "StaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "department" TEXT,
    "qualification" TEXT,
    "hireDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "section" "SchoolSection",
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAssignment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffMemberId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "subjectId" TEXT,
    "subjectSchoolId" TEXT,
    "role" "StaffAssignmentRole" NOT NULL DEFAULT 'SUBJECT_TEACHER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAttendanceRecord" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffMemberId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" "StaffAttendanceStatus" NOT NULL,
    "minutesLate" INTEGER,
    "notes" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffAttendanceRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffLeaveRequest" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffMemberId" TEXT NOT NULL,
    "type" "LeaveType" NOT NULL,
    "status" "LeaveStatus" NOT NULL DEFAULT 'PENDING',
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffLeaveRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffMember_schoolId_idx" ON "StaffMember"("schoolId");

-- CreateIndex
CREATE INDEX "StaffMember_schoolId_status_idx" ON "StaffMember"("schoolId", "status");

-- CreateIndex
CREATE INDEX "StaffMember_schoolId_position_idx" ON "StaffMember"("schoolId", "position");

-- CreateIndex
CREATE INDEX "StaffMember_schoolId_lastName_firstName_idx" ON "StaffMember"("schoolId", "lastName", "firstName");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_schoolId_staffNumber_key" ON "StaffMember"("schoolId", "staffNumber");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_schoolId_userId_key" ON "StaffMember"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMember_id_schoolId_key" ON "StaffMember"("id", "schoolId");

-- CreateIndex
CREATE INDEX "Subject_schoolId_idx" ON "Subject"("schoolId");

-- CreateIndex
CREATE INDEX "Subject_schoolId_isActive_idx" ON "Subject"("schoolId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_schoolId_name_key" ON "Subject"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_id_schoolId_key" ON "Subject"("id", "schoolId");

-- CreateIndex
CREATE INDEX "StaffAssignment_schoolId_idx" ON "StaffAssignment"("schoolId");

-- CreateIndex
CREATE INDEX "StaffAssignment_classId_idx" ON "StaffAssignment"("classId");

-- CreateIndex
CREATE INDEX "StaffAssignment_staffMemberId_idx" ON "StaffAssignment"("staffMemberId");

-- CreateIndex
CREATE INDEX "StaffAssignment_academicYearId_idx" ON "StaffAssignment"("academicYearId");

-- CreateIndex
CREATE INDEX "StaffAssignment_subjectId_idx" ON "StaffAssignment"("subjectId");

-- CreateIndex
CREATE INDEX "StaffAssignment_classId_isActive_idx" ON "StaffAssignment"("classId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAssignment_staffMemberId_classId_subjectId_academicYea_key" ON "StaffAssignment"("staffMemberId", "classId", "subjectId", "academicYearId");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_schoolId_idx" ON "StaffAttendanceRecord"("schoolId");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_staffMemberId_termId_idx" ON "StaffAttendanceRecord"("staffMemberId", "termId");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_schoolId_date_idx" ON "StaffAttendanceRecord"("schoolId", "date");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_termId_idx" ON "StaffAttendanceRecord"("termId");

-- CreateIndex
CREATE INDEX "StaffAttendanceRecord_recordedById_idx" ON "StaffAttendanceRecord"("recordedById");

-- CreateIndex
CREATE UNIQUE INDEX "StaffAttendanceRecord_staffMemberId_date_key" ON "StaffAttendanceRecord"("staffMemberId", "date");

-- CreateIndex
CREATE INDEX "StaffLeaveRequest_schoolId_idx" ON "StaffLeaveRequest"("schoolId");

-- CreateIndex
CREATE INDEX "StaffLeaveRequest_staffMemberId_idx" ON "StaffLeaveRequest"("staffMemberId");

-- CreateIndex
CREATE INDEX "StaffLeaveRequest_schoolId_status_idx" ON "StaffLeaveRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "StaffLeaveRequest_schoolId_startDate_idx" ON "StaffLeaveRequest"("schoolId", "startDate");

-- CreateIndex
CREATE INDEX "StaffLeaveRequest_requestedById_idx" ON "StaffLeaveRequest"("requestedById");

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_staffMemberId_schoolId_fkey" FOREIGN KEY ("staffMemberId", "schoolId") REFERENCES "StaffMember"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "PhysicalClass"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_subjectId_subjectSchoolId_fkey" FOREIGN KEY ("subjectId", "subjectSchoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_staffMemberId_schoolId_fkey" FOREIGN KEY ("staffMemberId", "schoolId") REFERENCES "StaffMember"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_termId_schoolId_fkey" FOREIGN KEY ("termId", "schoolId") REFERENCES "Term"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAttendanceRecord" ADD CONSTRAINT "StaffAttendanceRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffLeaveRequest" ADD CONSTRAINT "StaffLeaveRequest_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffLeaveRequest" ADD CONSTRAINT "StaffLeaveRequest_staffMemberId_schoolId_fkey" FOREIGN KEY ("staffMemberId", "schoolId") REFERENCES "StaffMember"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffLeaveRequest" ADD CONSTRAINT "StaffLeaveRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffLeaveRequest" ADD CONSTRAINT "StaffLeaveRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written constraints the Prisma schema language cannot express.
-- Keep these in sync if the corresponding models change.
-- ---------------------------------------------------------------------------

-- A StaffAssignment carries its own nullable copy of the school id purely so
-- the optional subject relation can be a real composite foreign key. These two
-- checks stop that copy drifting: it is either absent, or equal to schoolId.
ALTER TABLE "StaffAssignment"
  ADD CONSTRAINT "StaffAssignment_subject_same_school"
  CHECK ("subjectSchoolId" IS NULL OR "subjectSchoolId" = "schoolId");

ALTER TABLE "StaffAssignment"
  ADD CONSTRAINT "StaffAssignment_subject_pair"
  CHECK (num_nulls("subjectId", "subjectSchoolId") IN (0, 2));

-- Postgres treats NULLs as distinct by default, which would let the same person
-- be made class teacher (subject = NULL) of the same class twice. NULLS NOT
-- DISTINCT makes those two rows collide.
DROP INDEX "StaffAssignment_staffMemberId_classId_subjectId_academicYea_key";

CREATE UNIQUE INDEX "StaffAssignment_staffMemberId_classId_subjectId_academicYea_key"
  ON "StaffAssignment" ("staffMemberId", "classId", "subjectId", "academicYearId")
  NULLS NOT DISTINCT;

-- At most one active class teacher per class per academic year. Mirrors the
-- one-active-enrolment index on StudentClassEnrollment.
CREATE UNIQUE INDEX "StaffAssignment_one_active_class_teacher"
  ON "StaffAssignment" ("classId", "academicYearId")
  WHERE "isActive" AND "role" = 'CLASS_TEACHER';

-- Leave cannot end before it starts.
ALTER TABLE "StaffLeaveRequest"
  ADD CONSTRAINT "StaffLeaveRequest_dates_ordered"
  CHECK ("endDate" >= "startDate");

-- Minutes late are meaningful only on a LATE record, and must be positive.
ALTER TABLE "StaffAttendanceRecord"
  ADD CONSTRAINT "StaffAttendanceRecord_minutes_late"
  CHECK (
    ("status" = 'LATE' AND "minutesLate" > 0)
    OR ("status" <> 'LATE' AND "minutesLate" IS NULL)
  );
