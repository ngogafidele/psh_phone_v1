-- Drops the separators from generated student numbers:
-- KHA-2026-0024 becomes KHA20260024.
--
-- The value stays unambiguous without them. The prefix is letters-only
-- (createSchoolSchema enforces it), the year is four digits and the sequence
-- is four digits, so the letter/digit boundary ends the prefix and the last
-- four characters are always the sequence.
--
-- Removing characters could in principle collide two distinct numbers, so this
-- only rewrites values in the exact canonical shape — LETTERS-YYYY-NNNN, with
-- both numeric parts at their fixed width. Within one school those map
-- one-to-one onto the unseparated form, so the (schoolId, studentNumber)
-- unique index cannot be violated. Anything else, including the ZZ-VERIFY-*
-- fixtures the verification scripts create, is left exactly as it is.

UPDATE "Student"
SET "studentNumber" = replace("studentNumber", '-', '')
WHERE "studentNumber" ~ '^[A-Za-z]+-[0-9]{4}-[0-9]{4}$';
