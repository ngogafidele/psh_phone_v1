-- A student expelled by a discipline decision (2026-11-28). In a migration of
-- its own: Postgres refuses a new enum value used in the transaction that adds
-- it, and the next migration's CHECK names 'EXPELLED'.
ALTER TYPE "StudentStatus" ADD VALUE 'EXPELLED';
