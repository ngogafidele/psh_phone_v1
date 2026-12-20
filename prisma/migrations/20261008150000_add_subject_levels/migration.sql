-- Studies: the levels each subject is taught at, and its credits there.
--
-- Additive: one new table, and a unique subject code per school. Every school
-- already had distinct codes when this was written (checked against the data),
-- and ADD CONSTRAINT fails loudly if one does not. Written by hand because
-- `migrate dev` stops on the unique-index warning in a non-interactive shell.

-- CreateTable
CREATE TABLE "SubjectLevel" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubjectLevel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubjectLevel_subjectId_level_key" ON "SubjectLevel"("subjectId", "level");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectLevel_id_schoolId_key" ON "SubjectLevel"("id", "schoolId");

-- CreateIndex
CREATE INDEX "SubjectLevel_schoolId_level_idx" ON "SubjectLevel"("schoolId", "level");

-- CreateIndex: NULL codes stay distinct, so a subject may have none.
CREATE UNIQUE INDEX "Subject_schoolId_code_key" ON "Subject"("schoolId", "code");

-- AddForeignKey: composite, so a level row cannot name another school's subject.
ALTER TABLE "SubjectLevel" ADD CONSTRAINT "SubjectLevel_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Whole, positive credits. Both columns are NOT NULL, so no three-valued logic.
ALTER TABLE "SubjectLevel" ADD CONSTRAINT "SubjectLevel_credits_check"
  CHECK ("credits" > 0);

-- The same level names as PhysicalClass.level (lib/academic-levels.ts). Which
-- of them a given school offers depends on its type, and is checked in the
-- action; this only refuses names that are no level at all.
ALTER TABLE "SubjectLevel" ADD CONSTRAINT "SubjectLevel_level_check"
  CHECK ("level" IN (
    'Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6',
    'Senior 1', 'Senior 2', 'Senior 3', 'Senior 4', 'Senior 5', 'Senior 6'
  ));
