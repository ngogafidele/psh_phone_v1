-- Profile photos for students and staff, stored on Cloudinary.
--
-- Additive only: one nullable column on each table. The database keeps the
-- image's public ID, not the image or a URL — the URL is built from the ID at
-- display time, so a change of delivery settings never needs a data migration.

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "photoPublicId" TEXT;

-- AlterTable
ALTER TABLE "StaffMember" ADD COLUMN     "photoPublicId" TEXT;
