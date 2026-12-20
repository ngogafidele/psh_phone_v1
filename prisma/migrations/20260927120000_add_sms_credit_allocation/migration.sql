-- Lets a System Monitor put SMS in a school's wallet without a request.
--
-- An allocation is an SmsCreditRequest born APPROVED, so the derived wallet
-- balance, the decision CHECKs and the one-pending index all apply unchanged.
-- Additive: every existing row is a real request, hence the false default.

-- AlterTable
ALTER TABLE "SmsCreditRequest" ADD COLUMN "isAllocation" BOOLEAN NOT NULL DEFAULT false;

-- An allocation is never waiting on anyone, and never refused.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_allocation_check"
  CHECK (NOT "isAllocation" OR "status" = 'APPROVED');
