-- A student's address by Rwanda's administrative levels: District, Sector,
-- Cell and Village. Additive and optional: four nullable text columns, so
-- existing rows need no backfill. Written by hand, as `migrate dev` hangs here.
ALTER TABLE "Student" ADD COLUMN "district" TEXT,
  ADD COLUMN "sector" TEXT,
  ADD COLUMN "cell" TEXT,
  ADD COLUMN "village" TEXT;
