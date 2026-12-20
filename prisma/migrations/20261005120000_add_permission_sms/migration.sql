-- Guardian notices about a student's permission to leave.
--
-- Written by hand, like add_sms_broadcasts, whose pattern it follows: a third
-- possible subject for a message, as a nullable (id, schoolId) pair with its
-- own copy of the school, pinned by CHECKs so the composite foreign key can
-- never silently stop being checked.
--
-- Additive only. No existing row changes: every current message has its
-- permission columns NULL, so it still has exactly one subject.

-- The composite foreign key needs (id, schoolId) to be unique. id is already
-- the primary key, so this cannot fail on existing rows.
CREATE UNIQUE INDEX "StudentPermission_id_schoolId_key" ON "StudentPermission"("id", "schoolId");

-- AlterTable
ALTER TABLE "SmsMessage" ADD COLUMN "permissionId" TEXT,
ADD COLUMN "permissionSchoolId" TEXT;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_permissionId_permissionSchoolId_fkey" FOREIGN KEY ("permissionId", "permissionSchoolId") REFERENCES "StudentPermission"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "SmsMessage_permissionId_idx" ON "SmsMessage"("permissionId");

-- The copy is absent or equal to schoolId, and present exactly when the id is.
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_permissionSchoolId_check"
  CHECK ("permissionSchoolId" IS NULL OR "permissionSchoolId" = "schoolId");

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_permission_pair_check"
  CHECK (num_nulls("permissionId", "permissionSchoolId") IN (0, 2));

-- Every message is still about exactly one thing, now one of three.
ALTER TABLE "SmsMessage" DROP CONSTRAINT "SmsMessage_one_subject_check";

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_one_subject_check"
  CHECK (num_nonnulls("disciplineRecordId", "broadcastId", "permissionId") = 1);
