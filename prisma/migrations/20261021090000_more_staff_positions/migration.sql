-- Three more staff positions (2026-10-21): DOS (Director of Studies), Matron
-- and Patron. Adds only: no existing staff record changes. Placed in the order
-- the list shows them, as in schema.prisma.

ALTER TYPE "StaffPosition" ADD VALUE 'DOS' BEFORE 'TEACHER';
ALTER TYPE "StaffPosition" ADD VALUE 'MATRON' AFTER 'COUNSELLOR';
ALTER TYPE "StaffPosition" ADD VALUE 'PATRON' AFTER 'MATRON';
