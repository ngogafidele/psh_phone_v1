-- Editable term dates (Settings, 2026-11-09): who last changed a term's
-- dates, and a term never ends before it starts. Additive. Gaps between terms
-- are allowed (the user's decision); order and no overlap within a year are
-- checked by `setTermDates` (lib/academic-calendar.ts) under a row lock.

-- AlterTable
ALTER TABLE "Term" ADD COLUMN     "datesUpdatedById" TEXT;

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_datesUpdatedById_fkey" FOREIGN KEY ("datesUpdatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Term" ADD CONSTRAINT "Term_dates_check" CHECK ("startDate" <= "endDate");
