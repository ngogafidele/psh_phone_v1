-- Account-link SMS (stage 4): an account link texted to someone with only a
-- phone is an ordinary SmsMessage, so the school's wallet, its lock and the
-- delivery checks apply unchanged (decision, 2026-10-20).
--
-- Such a message is about a person, not a student, so `studentId` becomes
-- optional. Prisma needs every scalar of a composite relation to share
-- nullability, so the student relation gets its own copy of the school
-- (`studentSchoolId`), pinned to `schoolId` by a CHECK — the
-- StaffAssignment.subjectSchoolId workaround. Every existing row has a
-- student, so the copy is backfilled from `schoolId` before the new foreign
-- key exists, and no existing row changes in meaning.
--
-- Hand-written from `prisma migrate diff`, reordered to backfill first.

-- 1. The new columns, empty.
ALTER TABLE "SmsMessage" ADD COLUMN "studentSchoolId" TEXT,
ADD COLUMN "accountLinkId" TEXT;

-- 2. Backfill: every existing message has a student in its own school.
UPDATE "SmsMessage" SET "studentSchoolId" = "schoolId" WHERE "studentId" IS NOT NULL;

-- 3. Move the student relation onto the copy, and make the student optional.
ALTER TABLE "SmsMessage" DROP CONSTRAINT "SmsMessage_studentId_schoolId_fkey";
ALTER TABLE "SmsMessage" ALTER COLUMN "studentId" DROP NOT NULL;
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_studentId_studentSchoolId_fkey" FOREIGN KEY ("studentId", "studentSchoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. The account-link subject. RESTRICT: a charged SMS is part of a wallet's
-- history, so its link cannot be deleted from under it.
CREATE INDEX "SmsMessage_accountLinkId_idx" ON "SmsMessage"("accountLinkId");
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_accountLinkId_fkey" FOREIGN KEY ("accountLinkId") REFERENCES "AccountLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The copy is set exactly when there is a student, and equals the row's
-- school. Without it, a student with a NULL copy would escape the foreign key
-- (MATCH SIMPLE skips rows with any NULL).
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_student_school_check"
  CHECK (("studentId" IS NULL AND "studentSchoolId" IS NULL)
      OR ("studentId" IS NOT NULL AND "studentSchoolId" = "schoolId"));

-- A message has a student exactly when it is not an account link.
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_student_check"
  CHECK (("accountLinkId" IS NULL) = ("studentId" IS NOT NULL));

-- Still exactly one subject, now one of four.
ALTER TABLE "SmsMessage" DROP CONSTRAINT "SmsMessage_one_subject_check";
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_one_subject_check"
  CHECK (num_nonnulls("disciplineRecordId", "broadcastId", "permissionId", "accountLinkId") = 1);
