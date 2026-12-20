-- Settings, stage 1 (2026-11-09): the school's contact details, who last
-- changed its profile, who created an academic year, and at most one current
-- year and one current term per school. Additive; hand-written from
-- `migrate diff --from-config-datasource` plus the CHECKs and the indexes.

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "email" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "postalAddress" TEXT,
ADD COLUMN     "updatedById" TEXT;

-- AlterTable
ALTER TABLE "AcademicYear" ADD COLUMN     "createdById" TEXT;

-- AddForeignKey
ALTER TABLE "School" ADD CONSTRAINT "School_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Each contact detail is absent or a short, non-blank text, as
-- `schoolProfileSchema` (lib/schemas/school.ts) allows.
ALTER TABLE "School" ADD CONSTRAINT "School_phone_check"
  CHECK ("phone" IS NULL OR (length(btrim("phone")) > 0 AND length("phone") <= 30));
ALTER TABLE "School" ADD CONSTRAINT "School_email_check"
  CHECK ("email" IS NULL OR (length(btrim("email")) > 0 AND length("email") <= 160));
ALTER TABLE "School" ADD CONSTRAINT "School_postalAddress_check"
  CHECK ("postalAddress" IS NULL OR (length(btrim("postalAddress")) > 0 AND length("postalAddress") <= 80));

-- Before the indexes: should a school have more than one current year or
-- term (nothing prevented it until now), keep the latest-starting one.
UPDATE "AcademicYear" y SET "isCurrent" = false
WHERE y."isCurrent" AND EXISTS (
  SELECT 1 FROM "AcademicYear" other
  WHERE other."schoolId" = y."schoolId" AND other."isCurrent" AND other.id <> y.id
    AND (other."startDate", other.id) > (y."startDate", y.id)
);
UPDATE "Term" t SET "isCurrent" = false
WHERE t."isCurrent" AND EXISTS (
  SELECT 1 FROM "Term" other
  WHERE other."schoolId" = t."schoolId" AND other."isCurrent" AND other.id <> t.id
    AND (other."startDate", other.id) > (t."startDate", t.id)
);

-- At most one current academic year, and one current term, per school.
CREATE UNIQUE INDEX "AcademicYear_one_current" ON "AcademicYear"("schoolId") WHERE "isCurrent";
CREATE UNIQUE INDEX "Term_one_current" ON "Term"("schoolId") WHERE "isCurrent";
