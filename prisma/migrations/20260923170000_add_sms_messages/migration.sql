-- Guardian SMS notifications for discipline records.
--
-- Written by hand rather than generated: `migrate dev` wanted interactive
-- confirmation for the DisciplineRecord unique index below, and this database
-- holds real data. The index cannot fail — "id" is already the primary key, so
-- (id, schoolId) is unique by construction; it exists only to give SmsMessage
-- a composite foreign-key target, the same pattern every other school-owned
-- relation here uses.

-- CreateEnum
CREATE TYPE "SmsStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "SmsMessage" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "disciplineRecordId" TEXT NOT NULL,
    "toPhone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "SmsStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "providerMessageId" TEXT,
    "failureReason" TEXT,
    "requestedById" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SmsMessage_schoolId_idx" ON "SmsMessage"("schoolId");

-- CreateIndex
CREATE INDEX "SmsMessage_studentId_idx" ON "SmsMessage"("studentId");

-- CreateIndex
CREATE INDEX "SmsMessage_disciplineRecordId_idx" ON "SmsMessage"("disciplineRecordId");

-- CreateIndex
CREATE INDEX "SmsMessage_schoolId_status_idx" ON "SmsMessage"("schoolId", "status");

-- CreateIndex
CREATE INDEX "SmsMessage_requestedById_idx" ON "SmsMessage"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineRecord_id_schoolId_key" ON "DisciplineRecord"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_disciplineRecordId_schoolId_fkey" FOREIGN KEY ("disciplineRecordId", "schoolId") REFERENCES "DisciplineRecord"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmsMessage" ADD CONSTRAINT "SmsMessage_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
