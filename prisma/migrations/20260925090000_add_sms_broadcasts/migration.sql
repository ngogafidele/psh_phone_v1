-- Messaging: messages a school writes itself and sends to guardians it chose.
--
-- Written by hand rather than generated. The generated version adds
-- "disciplineRecordSchoolId" and moves the foreign key onto it without a
-- backfill, which would leave every existing guardian notice with a NULL
-- there: Postgres skips a composite foreign key when any column is NULL, and
-- Prisma would read those messages as belonging to no discipline record.
--
-- No existing value changes. The one UPDATE fills the new column from
-- "schoolId", and the replacement foreign key checks exactly what the old one
-- did — (disciplineRecordId, schoolId) against DisciplineRecord(id, schoolId).

-- CreateTable
CREATE TABLE "SmsBroadcast" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsBroadcast_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsBroadcast_schoolId_createdAt_idx" ON "SmsBroadcast"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "SmsBroadcast_requestedById_idx" ON "SmsBroadcast"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "SmsBroadcast_id_schoolId_key" ON "SmsBroadcast"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "SmsBroadcast" ADD CONSTRAINT "SmsBroadcast_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsBroadcast" ADD CONSTRAINT "SmsBroadcast_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: both subjects optional, each with its own copy of the school.
ALTER TABLE "SmsMessage" ADD COLUMN     "broadcastId" TEXT,
ADD COLUMN     "broadcastSchoolId" TEXT,
ADD COLUMN     "disciplineRecordSchoolId" TEXT,
ALTER COLUMN "disciplineRecordId" DROP NOT NULL;

-- Backfill: every existing message is a discipline notice.
UPDATE "SmsMessage" SET "disciplineRecordSchoolId" = "schoolId" WHERE "disciplineRecordId" IS NOT NULL;

-- DropForeignKey / AddForeignKey: the discipline link moves onto its own copy.
ALTER TABLE "SmsMessage" DROP CONSTRAINT "SmsMessage_disciplineRecordId_schoolId_fkey";

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineRecordId_disciplineRecordSchoolId_fkey" FOREIGN KEY ("disciplineRecordId", "disciplineRecordSchoolId") REFERENCES "DisciplineRecord"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_broadcastId_broadcastSchoolId_fkey" FOREIGN KEY ("broadcastId", "broadcastSchoolId") REFERENCES "SmsBroadcast"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "SmsMessage_broadcastId_status_idx" ON "SmsMessage"("broadcastId", "status");

-- The copies exist only because Prisma needs them; these stop them drifting.
-- Each is absent or equal to schoolId, and present exactly when its id is —
-- otherwise the composite key would silently stop being checked.
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineRecordSchoolId_check"
  CHECK ("disciplineRecordSchoolId" IS NULL OR "disciplineRecordSchoolId" = "schoolId");

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineRecord_pair_check"
  CHECK (num_nulls("disciplineRecordId", "disciplineRecordSchoolId") IN (0, 2));

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_broadcastSchoolId_check"
  CHECK ("broadcastSchoolId" IS NULL OR "broadcastSchoolId" = "schoolId");

ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_broadcast_pair_check"
  CHECK (num_nulls("broadcastId", "broadcastSchoolId") IN (0, 2));

-- Every message is about exactly one thing.
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_one_subject_check"
  CHECK (num_nonnulls("disciplineRecordId", "broadcastId") = 1);
