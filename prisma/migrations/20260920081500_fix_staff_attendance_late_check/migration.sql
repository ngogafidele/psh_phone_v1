-- The original CHECK relied on three-valued logic and let a LATE record with a
-- NULL minutesLate through:
--
--   ("status" = 'LATE' AND "minutesLate" > 0)      -- TRUE AND NULL -> NULL
--   OR ("status" <> 'LATE' AND "minutesLate" IS NULL)  -- FALSE
--   => NULL, and a CHECK only rejects on FALSE.
--
-- A CASE expression always yields TRUE or FALSE, so there is no NULL to leak.

ALTER TABLE "StaffAttendanceRecord"
  DROP CONSTRAINT "StaffAttendanceRecord_minutes_late";

ALTER TABLE "StaffAttendanceRecord"
  ADD CONSTRAINT "StaffAttendanceRecord_minutes_late"
  CHECK (
    CASE
      WHEN "status" = 'LATE' THEN "minutesLate" IS NOT NULL AND "minutesLate" > 0
      ELSE "minutesLate" IS NULL
    END
  );
