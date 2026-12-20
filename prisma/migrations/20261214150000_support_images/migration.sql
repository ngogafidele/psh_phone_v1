-- Images in support chats (2026-12-14): one table, and a message may be only
-- images. Generated with `prisma migrate diff` (offline), plus the CHECKs.
-- AlterTable
ALTER TABLE "SupportMessage" ADD COLUMN     "imageCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "SupportImage" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "messageId" TEXT,
    "messageSchoolId" TEXT,
    "position" INTEGER NOT NULL,
    "publicId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupportImage_publicId_key" ON "SupportImage"("publicId");

-- CreateIndex
CREATE INDEX "SupportImage_schoolId_idx" ON "SupportImage"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "SupportImage_messageId_position_key" ON "SupportImage"("messageId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "SupportMessage_id_schoolId_key" ON "SupportMessage"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "SupportImage" ADD CONSTRAINT "SupportImage_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportImage" ADD CONSTRAINT "SupportImage_messageId_messageSchoolId_fkey" FOREIGN KEY ("messageId", "messageSchoolId") REFERENCES "SupportMessage"("id", "schoolId") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_imageCount_check"
  CHECK ("imageCount" BETWEEN 0 AND 3);

-- A message has words, or images, or both.
ALTER TABLE "SupportMessage" DROP CONSTRAINT "SupportMessage_body_check";
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_body_check"
  CHECK ((length(trim("body")) > 0 OR "imageCount" > 0) AND length("body") <= 2000);

-- The message is this school's: both set, and the copy is the school, or
-- neither. Stated with IS NOT NULL: a CHECK passes on NULL.
ALTER TABLE "SupportImage" ADD CONSTRAINT "SupportImage_message_check"
  CHECK (("messageId" IS NULL AND "messageSchoolId" IS NULL)
      OR ("messageId" IS NOT NULL AND "messageSchoolId" IS NOT NULL AND "messageSchoolId" = "schoolId"));

ALTER TABLE "SupportImage" ADD CONSTRAINT "SupportImage_position_check"
  CHECK ("position" BETWEEN 0 AND 2);
