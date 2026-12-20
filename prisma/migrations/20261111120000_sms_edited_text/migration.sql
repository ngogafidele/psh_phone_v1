-- An SMS whose words an administrator wrote, rather than the standard text
-- (2026-11-11). A discipline record's latest edited text becomes the wording
-- its next edit starts from. Additive: every existing message is standard.

-- AlterTable
ALTER TABLE "SmsMessage" ADD COLUMN "isEdited" BOOLEAN NOT NULL DEFAULT false;
