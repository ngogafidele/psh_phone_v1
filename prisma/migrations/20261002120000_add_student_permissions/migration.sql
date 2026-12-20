-- Permissions: a student allowed to leave the school, and their return.
--
-- Additive only: one new table, nothing existing changes. Written by hand so
-- the CHECKs below sit beside the generated DDL.

-- CreateTable
CREATE TABLE "StudentPermission" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "departsAt" TIMESTAMP(3) NOT NULL,
    "returnsBy" TIMESTAMP(3) NOT NULL,
    "grantedById" TEXT NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "returnRecordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentPermission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentPermission_schoolId_createdAt_idx" ON "StudentPermission"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentPermission_schoolId_returnedAt_idx" ON "StudentPermission"("schoolId", "returnedAt");

-- CreateIndex
CREATE INDEX "StudentPermission_studentId_idx" ON "StudentPermission"("studentId");

-- CreateIndex
CREATE INDEX "StudentPermission_grantedById_idx" ON "StudentPermission"("grantedById");

-- CreateIndex
CREATE INDEX "StudentPermission_returnRecordedById_idx" ON "StudentPermission"("returnRecordedById");

-- AddForeignKey
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: composite, so a permission cannot name another school's student.
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_returnRecordedById_fkey" FOREIGN KEY ("returnRecordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Back after leaving. Both columns are NOT NULL, so no three-valued logic.
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_window_check"
  CHECK ("returnsBy" > "departsAt");

-- A confirmed return records both when and who; neither without the other.
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_return_pair_check"
  CHECK (num_nulls("returnedAt", "returnRecordedById") IN (0, 2));

-- Nobody comes back before they left. Nullness is stated explicitly: a bare
-- comparison with a NULL "returnedAt" is unknown, and a CHECK only rejects
-- false (the add_sms_wallet lesson).
ALTER TABLE "StudentPermission" ADD CONSTRAINT "StudentPermission_returned_after_departure_check"
  CHECK ("returnedAt" IS NULL OR "returnedAt" >= "departsAt");
