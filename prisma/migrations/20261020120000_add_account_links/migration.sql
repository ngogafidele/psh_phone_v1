-- Account links: one-time links that set a password, replacing temporary
-- passwords for new accounts and resets. Additive only: no existing row or
-- column changes, and existing accounts are untouched.
--
-- Hand-written from `prisma migrate diff`, plus the constraints Prisma cannot
-- express (see the model's comment in schema.prisma).

-- CreateEnum
CREATE TYPE "AccountLinkPurpose" AS ENUM ('SETUP', 'RESET');

-- CreateTable
CREATE TABLE "AccountLink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" "AccountLinkPurpose" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenEncrypted" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "issuedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccountLink_tokenHash_key" ON "AccountLink"("tokenHash");

-- CreateIndex
CREATE INDEX "AccountLink_userId_idx" ON "AccountLink"("userId");

-- CreateIndex
CREATE INDEX "AccountLink_issuedById_idx" ON "AccountLink"("issuedById");

-- AddForeignKey
ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One open link per account. Issuing a new link revokes the open one first, in
-- the same transaction; an expired link still counts as open until then.
CREATE UNIQUE INDEX "AccountLink_one_open_per_user" ON "AccountLink"("userId")
  WHERE "usedAt" IS NULL AND "revokedAt" IS NULL;

-- A SHA-256 digest in lower-case hex, never the link itself.
ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_token_hash_check"
  CHECK ("tokenHash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_expiry_check"
  CHECK ("expiresAt" > "createdAt");

-- A link ends one way: used or revoked, not both.
ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_one_ending_check"
  CHECK ("usedAt" IS NULL OR "revokedAt" IS NULL);

-- A spent link keeps no readable copy.
ALTER TABLE "AccountLink" ADD CONSTRAINT "AccountLink_spent_copy_check"
  CHECK (("usedAt" IS NULL AND "revokedAt" IS NULL) OR "tokenEncrypted" IS NULL);
