-- School classification: General Education or TVET, above the existing type.
--
-- Additive. Every existing school becomes General Education with no nursery,
-- keeping its type, so nothing about it changes. `type` becomes nullable: a
-- TVET school has none, nor does a General Education school that runs only
-- nursery. Written by hand (see context/gotchas.md).

-- CreateEnum
CREATE TYPE "SchoolCategory" AS ENUM ('GENERAL_EDUCATION', 'TVET');

-- AlterEnum: nursery classes and subjects carry a section in a mixed school.
ALTER TYPE "SchoolSection" ADD VALUE 'NURSERY' BEFORE 'PRIMARY';

-- AlterTable
ALTER TABLE "School"
  ADD COLUMN "category" "SchoolCategory" NOT NULL DEFAULT 'GENERAL_EDUCATION',
  ADD COLUMN "hasNursery" BOOLEAN NOT NULL DEFAULT false,
  ALTER COLUMN "type" DROP NOT NULL;

-- A TVET school has no type and no nursery (it teaches Levels 3-5). A General
-- Education school runs at least one of nursery, primary and secondary.
ALTER TABLE "School" ADD CONSTRAINT "School_classification_check" CHECK (
  ("category" = 'TVET' AND "type" IS NULL AND "hasNursery" = false)
  OR ("category" = 'GENERAL_EDUCATION' AND ("type" IS NOT NULL OR "hasNursery" = true))
);

-- Widen the level names a subject can be taught at (lib/academic-levels.ts):
-- Nursery 1-3 for General Education, Level 3-5 for TVET. Which of them a
-- given school offers is still checked in the action.
ALTER TABLE "SubjectLevel" DROP CONSTRAINT "SubjectLevel_level_check";
ALTER TABLE "SubjectLevel" ADD CONSTRAINT "SubjectLevel_level_check"
  CHECK ("level" IN (
    'Nursery 1', 'Nursery 2', 'Nursery 3',
    'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6',
    'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6',
    'Level 3', 'Level 4', 'Level 5'
  ));
