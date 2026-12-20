-- Studies: each subject belongs to one level (decided 2026-10-25), and has no
-- credits for now. Replaces SubjectLevel, where one subject was taught at many
-- levels with credits at each.
--
-- Written by hand. Every subject was deleted on 2026-10-25 before this was
-- written, so there is nothing to carry over; a database that still has
-- subjects stops here rather than guess which level each belongs to.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Subject") THEN
    RAISE EXCEPTION 'subjects_per_level: the Subject table must be empty. Delete the subjects (and teaching posts that name them) first.';
  END IF;
END $$;

-- DropTable: its foreign key and CHECKs go with it.
DROP TABLE "SubjectLevel";

-- Names and codes are now unique within a level, not across the school.
DROP INDEX "Subject_schoolId_name_key";
DROP INDEX "Subject_schoolId_code_key";

-- The table is empty, so a required column needs no backfill.
ALTER TABLE "Subject" ADD COLUMN "level" TEXT NOT NULL;

CREATE UNIQUE INDEX "Subject_schoolId_level_name_key" ON "Subject"("schoolId", "level", "name");

-- NULL codes stay distinct, so a subject may have none.
CREATE UNIQUE INDEX "Subject_schoolId_level_code_key" ON "Subject"("schoolId", "level", "code");

-- The level names in lib/academic-levels.ts, as SubjectLevel_level_check was.
-- Which of them a given school offers is checked in the action.
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_level_check"
  CHECK ("level" IN (
    'Nursery 1', 'Nursery 2', 'Nursery 3',
    'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6',
    'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6',
    'Level 3', 'Level 4', 'Level 5'
  ));
