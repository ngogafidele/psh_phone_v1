-- One Name instead of first/middle/last, for students and staff; Parent 1 and
-- Parent 2 instead of the guardian fields.
--
-- Destructive by decision (2026-10-14): the separate name parts, every
-- guardian email and every guardian relationship are dropped and cannot be
-- rebuilt. Written by hand: a required column on populated tables needs the
-- add / backfill / SET NOT NULL steps, and `migrate dev` hangs here.

-- Student: name, surname first ("Mugisha Jean Paul"), spaces collapsed.
ALTER TABLE "Student" ADD COLUMN "name" TEXT;
UPDATE "Student" SET "name" = regexp_replace(
  btrim(concat_ws(' ', "lastName", "firstName", "middleName")), '\s+', ' ', 'g');
ALTER TABLE "Student" ALTER COLUMN "name" SET NOT NULL;

DROP INDEX "Student_schoolId_lastName_firstName_idx";
ALTER TABLE "Student" DROP COLUMN "firstName",
  DROP COLUMN "middleName",
  DROP COLUMN "lastName";
CREATE INDEX "Student_schoolId_name_idx" ON "Student"("schoolId", "name");

-- Student: the guardian becomes Parent 1, in place, so names and numbers stay.
ALTER TABLE "Student" RENAME COLUMN "guardianName" TO "parent1Name";
ALTER TABLE "Student" RENAME COLUMN "guardianPhone" TO "parent1Phone";
ALTER TABLE "Student" DROP COLUMN "guardianEmail",
  DROP COLUMN "guardianRelationship";
ALTER TABLE "Student" ADD COLUMN "parent2Name" TEXT,
  ADD COLUMN "parent2Phone" TEXT;

-- StaffMember: the same single name.
ALTER TABLE "StaffMember" ADD COLUMN "name" TEXT;
UPDATE "StaffMember" SET "name" = regexp_replace(
  btrim(concat_ws(' ', "lastName", "firstName", "middleName")), '\s+', ' ', 'g');
ALTER TABLE "StaffMember" ALTER COLUMN "name" SET NOT NULL;

DROP INDEX "StaffMember_schoolId_lastName_firstName_idx";
ALTER TABLE "StaffMember" DROP COLUMN "firstName",
  DROP COLUMN "middleName",
  DROP COLUMN "lastName";
CREATE INDEX "StaffMember_schoolId_name_idx" ON "StaffMember"("schoolId", "name");
