-- TVET marks, Stage 2 (2026-12-09), part 1 of 2: the three TVET assessment
-- kinds. New enum values get a migration of their own: a value added in a
-- transaction cannot be used in that same transaction, and the next
-- migration's CHECK names them.

-- AlterEnum
ALTER TYPE "AssessmentKind" ADD VALUE 'FORMATIVE';
ALTER TYPE "AssessmentKind" ADD VALUE 'INTEGRATED';
ALTER TYPE "AssessmentKind" ADD VALUE 'COMPREHENSIVE';
