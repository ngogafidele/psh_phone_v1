-- Phone app sessions (2026-12-20).
--
-- One row per signed-in phone using the Prime School Hub app through
-- /api/mobile/v1. The website keeps NextAuth's cookie and never reads this
-- table. Only a new table: no existing table or row changes, so nobody gains
-- or loses anything by this migration.
-- CreateTable
CREATE TABLE "MobileSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "previousTokenHash" TEXT,
    "deviceName" TEXT,
    "platform" TEXT,
    "appVersion" TEXT,
    "pushToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "MobileSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MobileSession_refreshTokenHash_key" ON "MobileSession"("refreshTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "MobileSession_previousTokenHash_key" ON "MobileSession"("previousTokenHash");

-- CreateIndex
CREATE INDEX "MobileSession_userId_idx" ON "MobileSession"("userId");

-- CreateIndex
CREATE INDEX "MobileSession_userId_revokedAt_idx" ON "MobileSession"("userId", "revokedAt");

-- AddForeignKey
ALTER TABLE "MobileSession" ADD CONSTRAINT "MobileSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Not expressible in the Prisma schema. Keep in sync with schema comments.
-- ---------------------------------------------------------------------------

-- When and why a session ended are recorded together, or not at all.
ALTER TABLE "MobileSession"
  ADD CONSTRAINT "MobileSession_revoked_check"
  CHECK (num_nulls("revokedAt", "revokedReason") IN (0, 2));

-- Only the platforms the app is built for.
ALTER TABLE "MobileSession"
  ADD CONSTRAINT "MobileSession_platform_check"
  CHECK ("platform" IS NULL OR "platform" IN ('android', 'ios'));
