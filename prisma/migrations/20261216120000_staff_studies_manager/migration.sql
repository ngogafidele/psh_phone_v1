-- A staff member given full Studies management (2026-12-16).
--
-- An administrator or System Monitor switches it on from the staff member's
-- page; it gives what the DOS has by position (subjects, every subject's
-- marks, remarks, report cards, every Studies download, the timetables).
-- Every existing row starts off, so nobody gains anything by this migration.

-- AlterTable
ALTER TABLE "StaffMember" ADD COLUMN "studiesManager" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "studiesManagerSetAt" TIMESTAMP(3),
ADD COLUMN "studiesManagerSetById" TEXT;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_studiesManagerSetById_fkey" FOREIGN KEY ("studiesManagerSetById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- Who changed it and when are recorded together, or not at all.
ALTER TABLE "StaffMember"
  ADD CONSTRAINT "StaffMember_studiesManager_set_check"
  CHECK (num_nulls("studiesManagerSetAt", "studiesManagerSetById") IN (0, 2));
