-- The CHECK added an hour earlier let a record keep its class link with no
-- copy of the school: "copy = schoolId" is NULL for a missing copy, and a CHECK
-- passes on NULL. Say outright that the copy is there.
ALTER TABLE "DisciplineRecord" DROP CONSTRAINT "DisciplineRecord_classDeduction_school_check";

ALTER TABLE "DisciplineRecord" ADD CONSTRAINT "DisciplineRecord_classDeduction_school_check" CHECK (
  ("classDeductionId" IS NULL AND "classDeductionSchoolId" IS NULL)
  OR (
    "classDeductionId" IS NOT NULL
    AND "classDeductionSchoolId" IS NOT NULL
    AND "classDeductionSchoolId" = "schoolId"
  )
);
