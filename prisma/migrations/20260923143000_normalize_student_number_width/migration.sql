-- Normalises generated student numbers to a fixed 4-digit sequence:
-- KHA-2026-024 becomes KHA-2026-0024.
--
-- Width has to be uniform within a school, not merely agreed going forward.
-- The Student ID column sorts lexicographically, so a 3-digit and a 4-digit
-- number in the same school sort wrongly against each other — "KHA-2026-0027"
-- would come before "KHA-2026-024".
--
-- Zero-padding cannot collide: it maps distinct numbers to distinct strings,
-- so the (schoolId, studentNumber) unique index is safe. Only values already
-- in the canonical PREFIX-YYYY-N shape with a short tail are touched; a
-- hand-typed ID of any other form is left exactly as it is.

UPDATE "Student"
SET "studentNumber" =
  split_part("studentNumber", '-', 1) || '-' ||
  split_part("studentNumber", '-', 2) || '-' ||
  lpad(split_part("studentNumber", '-', 3), 4, '0')
WHERE "studentNumber" ~ '^[A-Za-z]+-[0-9]{4}-[0-9]+$'
  AND length(split_part("studentNumber", '-', 3)) < 4;
