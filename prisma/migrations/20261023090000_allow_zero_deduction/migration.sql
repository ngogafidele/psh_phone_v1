-- A recorder may lower a violation's deduction, down to 0 (2026-10-23): a
-- violation can be logged without costing the student any points. The
-- application caps it at the violation's configured deduction; the database
-- only refuses a negative one, which would give points back. Every existing
-- row is above 0 already.

ALTER TABLE "DisciplineRecord"
  DROP CONSTRAINT "DisciplineRecord_pointsDeducted_positive";

ALTER TABLE "DisciplineRecord"
  ADD CONSTRAINT "DisciplineRecord_pointsDeducted_nonnegative"
  CHECK ("pointsDeducted" >= 0);
