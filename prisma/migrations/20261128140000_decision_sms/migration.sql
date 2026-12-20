-- Guardian notices about a decision taken below the red line (2026-11-28).
--
-- Written by hand, following add_permission_sms: a fifth possible subject
-- for a message, as a nullable (id, schoolId) pair with its own copy of the
-- school, pinned by CHECKs so the composite foreign key can never silently
-- stop being checked.
--
-- Additive only: every current message has these columns NULL, so it still
-- has exactly one subject. DisciplineDecision already has its
-- (id, schoolId) unique index (discipline_decisions).

-- AlterTable
ALTER TABLE "SmsMessage" ADD COLUMN "disciplineDecisionId" TEXT,
ADD COLUMN "disciplineDecisionSchoolId" TEXT;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineDecisionId_disciplineDecisionSchoolId_fkey" FOREIGN KEY ("disciplineDecisionId", "disciplineDecisionSchoolId") REFERENCES "DisciplineDecision"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "SmsMessage_disciplineDecisionId_idx" ON "SmsMessage"("disciplineDecisionId");

-- The copy is absent or equal to schoolId, and present exactly when the id is.
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineDecisionSchoolId_check"
  CHECK ("disciplineDecisionSchoolId" IS NULL OR "disciplineDecisionSchoolId" = "schoolId");

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineDecision_pair_check"
  CHECK (num_nulls("disciplineDecisionId", "disciplineDecisionSchoolId") IN (0, 2));

-- Still exactly one subject, now one of five.
ALTER TABLE "SmsMessage" DROP CONSTRAINT "SmsMessage_one_subject_check";
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_one_subject_check"
  CHECK (num_nonnulls("disciplineRecordId", "broadcastId", "permissionId", "accountLinkId", "disciplineDecisionId") = 1);
