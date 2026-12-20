-- Emails about waiting support messages (2026-12-14): how far each side of a
-- chat has been emailed. Additive. Generated with `prisma migrate diff` (offline).
-- AlterTable
ALTER TABLE "SupportChat" ADD COLUMN     "monitorsEmailedUpTo" TIMESTAMP(3),
ADD COLUMN     "userEmailedUpTo" TIMESTAMP(3);

