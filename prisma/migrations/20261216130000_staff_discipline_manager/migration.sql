-- A staff member given full Discipline management (2026-12-16).
--
-- An administrator or System Monitor switches it on from the staff member's
-- page; it gives what an administrator has in Discipline (the violations
-- list, the red line, decisions, a violation for a whole class, editing and
-- deleting any record, the parent's text before it goes), but not the
-- current term. Every existing row starts off, so nobody gains anything by
-- this migration.

-- AlterTable
ALTER TABLE "StaffMember" ADD COLUMN "disciplineManager" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "disciplineManagerSetAt" TIMESTAMP(3),
ADD COLUMN "disciplineManagerSetById" TEXT;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_disciplineManagerSetById_fkey" FOREIGN KEY ("disciplineManagerSetById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- Who changed it and when are recorded together, or not at all.
ALTER TABLE "StaffMember"
  ADD CONSTRAINT "StaffMember_disciplineManager_set_check"
  CHECK (num_nulls("disciplineManagerSetAt", "disciplineManagerSetById") IN (0, 2));
