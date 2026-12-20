-- Per-school feature switches: the CHECK on the feature key.
--
-- The table itself is created by 20261014060239_add_school_feature_settings,
-- which `migrate dev --create-only` wrote. No row means the feature is on, so
-- nothing is backfilled.
--
-- Keys are lower-case words (lib/features.ts). The action checks the exact
-- list; this only keeps the column from holding something that is not a key.
ALTER TABLE "SchoolFeatureSetting" ADD CONSTRAINT "SchoolFeatureSetting_feature_check"
  CHECK ("feature" ~ '^[a-z]+$');
