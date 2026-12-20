-- Lets a System Monitor take unused SMS back out of a school's wallet.
--
-- A reduction is an allocation with a negative `approvedQuantity`, so the
-- derived balance (sum of approved quantities less what was charged) needs no
-- change. `requestedQuantity` keeps the amount as entered, always positive.
--
-- Additive in effect: every existing row already satisfies both constraints
-- (requests and allocations are positive, and each allocation's two
-- quantities are equal). ADD CONSTRAINT would fail loudly otherwise.
--
-- That a reduction never takes a wallet below zero is not a row constraint —
-- it depends on other rows — and is enforced under the School row lock by
-- `reduceCredits` (lib/messaging/wallet.ts), the same lock sending takes.

ALTER TABLE "SmsCreditRequest" DROP CONSTRAINT "SmsCreditRequest_approvedQuantity_check";

-- Only an allocation may be negative; a school's own request is never granted
-- a negative amount, and nothing is ever zero.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_approvedQuantity_check"
  CHECK (
    ("status" = 'APPROVED' AND "approvedQuantity" IS NOT NULL
      AND ("approvedQuantity" > 0 OR ("isAllocation" AND "approvedQuantity" < 0)))
    OR ("status" <> 'APPROVED' AND "approvedQuantity" IS NULL)
  );

-- An allocation's amount is the one entered: added as is, or removed whole.
ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_allocation_quantity_check"
  CHECK (NOT "isAllocation" OR abs("approvedQuantity") = "requestedQuantity");
