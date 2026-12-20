-- Adds School.studentNumberPrefix, the leading segment of a generated student
-- number ("KHA" in KHA-2026-0001).
--
-- Added nullable, backfilled, then made NOT NULL, because the column is
-- required and the table already has rows.
--
-- The backfill prefers what each school is already using: the prefix is read
-- off one of its existing student numbers, so KHA/RGS/NPS survive exactly as
-- they are. Only a school with no students yet falls back to a name-derived
-- value, and that one has nothing to stay consistent with.

-- AlterTable
ALTER TABLE "School" ADD COLUMN "studentNumberPrefix" TEXT;

-- Backfill 1: adopt the prefix this school's existing student numbers use.
UPDATE "School" s
SET "studentNumberPrefix" = (
  SELECT split_part(st."studentNumber", '-', 1)
  FROM "Student" st
  WHERE st."schoolId" = s."id"
  GROUP BY split_part(st."studentNumber", '-', 1)
  ORDER BY count(*) DESC
  LIMIT 1
)
WHERE EXISTS (SELECT 1 FROM "Student" st WHERE st."schoolId" = s."id");

-- Backfill 2: a school with no students takes the first letter of each of its
-- first three name words, which is the convention the seeded prefixes follow.
UPDATE "School"
SET "studentNumberPrefix" = upper(
  coalesce(substr(split_part("name", ' ', 1), 1, 1), '') ||
  coalesce(substr(split_part("name", ' ', 2), 1, 1), '') ||
  coalesce(substr(split_part("name", ' ', 3), 1, 1), '')
)
WHERE "studentNumberPrefix" IS NULL;

-- Backfill 3: last resort for a name that yields nothing usable.
UPDATE "School"
SET "studentNumberPrefix" = 'STU'
WHERE "studentNumberPrefix" IS NULL OR "studentNumberPrefix" = '';

-- AlterTable
ALTER TABLE "School" ALTER COLUMN "studentNumberPrefix" SET NOT NULL;
