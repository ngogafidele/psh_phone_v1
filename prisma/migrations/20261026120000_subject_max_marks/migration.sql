-- Studies: each subject's maximum marks per term at its level (decided
-- 2026-10-26), its weight on the report card. Required.
--
-- Written by hand. The development database had no subjects when this was
-- written, so the column needs no backfill; a database that has subjects
-- stops here rather than guess each one's maximum.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Subject") THEN
    RAISE EXCEPTION 'subject_max_marks: the Subject table must be empty. Give existing subjects a maximum first, or add the column nullable and backfill it.';
  END IF;
END $$;

ALTER TABLE "Subject" ADD COLUMN "maxMarks" INTEGER NOT NULL;

-- The same range as subjectSchema in lib/schemas/studies.ts.
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_maxMarks_range"
  CHECK ("maxMarks" BETWEEN 1 AND 1000);
