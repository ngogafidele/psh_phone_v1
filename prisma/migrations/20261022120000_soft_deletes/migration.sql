-- Soft deletion by System Monitors (2026-10-22): students, staff members and
-- discipline records gain who deleted them and when. Adds only: every
-- existing row stays as it is, not deleted. A deleted row is hidden by the
-- application and can be restored; nothing it owns is removed.

-- AlterTable
ALTER TABLE "DisciplineRecord" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "StaffMember" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedById" TEXT;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A deletion always names who made it, and a restore clears both.
ALTER TABLE "Student" ADD CONSTRAINT "Student_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));
