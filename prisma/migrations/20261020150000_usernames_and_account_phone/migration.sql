-- Usernames, email-optional accounts, and a phone on accounts (stage 2 of
-- account links). Every existing row passes every constraint below as it is:
-- each has an email, none has a username or phone yet. Nothing is backfilled,
-- and existing accounts keep signing in with their email.
--
-- Hand-written from `prisma migrate diff`, plus the CHECKs.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "phone" TEXT,
ADD COLUMN "username" TEXT,
ALTER COLUMN "email" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- Lower-case only, so the unique index is case-insensitive by construction,
-- and no "@", so a username can never be mistaken for an email at sign-in.
ALTER TABLE "User" ADD CONSTRAINT "User_username_check"
  CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9._]{3,30}$');

-- A Rwandan mobile in international form, as normaliseRwandanPhone writes it.
ALTER TABLE "User" ADD CONSTRAINT "User_phone_check"
  CHECK ("phone" IS NULL OR "phone" ~ '^\+2507[0-9]{8}$');

-- An account must be reachable: somewhere to send its links.
ALTER TABLE "User" ADD CONSTRAINT "User_contact_check"
  CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL);
