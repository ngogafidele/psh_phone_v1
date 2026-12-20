-- Corrects SmsCreditRequest_approvedQuantity_check from add_sms_wallet.
--
-- The original, ("status" = 'APPROVED' AND "approvedQuantity" > 0) OR ...,
-- let an APPROVED row with a NULL quantity through: NULL > 0 is unknown, the
-- whole expression is unknown, and a CHECK only rejects when it is false.
-- Caught by prisma/verify-wallet.mts. Nullness is now stated outright.
--
-- Safe to apply: no approved request can be NULL yet (the action always sets
-- it), and ADD CONSTRAINT would fail loudly if one were.

ALTER TABLE "SmsCreditRequest" DROP CONSTRAINT "SmsCreditRequest_approvedQuantity_check";

ALTER TABLE "SmsCreditRequest" ADD CONSTRAINT "SmsCreditRequest_approvedQuantity_check"
  CHECK (
    ("status" = 'APPROVED' AND "approvedQuantity" IS NOT NULL AND "approvedQuantity" > 0)
    OR ("status" <> 'APPROVED' AND "approvedQuantity" IS NULL)
  );
