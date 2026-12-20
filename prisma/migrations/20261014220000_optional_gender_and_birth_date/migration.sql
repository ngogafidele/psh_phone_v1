-- A System Monitor's Excel import may leave a student's gender and date of
-- birth empty; only the name and Parent 1 are required there. The form still
-- requires both. Relaxing NOT NULL touches no existing row.
ALTER TABLE "Student" ALTER COLUMN "gender" DROP NOT NULL,
  ALTER COLUMN "dateOfBirth" DROP NOT NULL;
