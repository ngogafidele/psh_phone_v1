-- School logos, stored on Cloudinary like student and staff photos.
--
-- "logoUrl" came with the initial schema and was never written by any code
-- (every row is NULL), so it is renamed rather than dropped and re-added. It
-- now holds a Cloudinary public ID, not a URL, matching
-- Student.photoPublicId: the URL is built at display time.
--
-- Prisma generates DROP + ADD for a rename; RENAME is written by hand so that,
-- had any value existed, it would have survived.

-- AlterTable
ALTER TABLE "School" RENAME COLUMN "logoUrl" TO "logoPublicId";
