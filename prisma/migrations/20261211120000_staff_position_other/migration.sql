-- The title of a staff member's position when it is Other (2026-12-11).
-- Nullable, so existing rows are untouched: an Other with no title still
-- shows "Other". Allowed only on OTHER, trimmed, 1-60 characters.
ALTER TABLE "StaffMember" ADD COLUMN "positionOther" TEXT;

ALTER TABLE "StaffMember" ADD CONSTRAINT "StaffMember_positionOther_check"
  CHECK (
    "positionOther" IS NULL
    OR (
      "position" = 'OTHER'
      AND "positionOther" = btrim("positionOther")
      AND char_length("positionOther") BETWEEN 1 AND 60
    )
  );
