-- Support: a school user's chat with the System Monitors (2026-12-14).
-- Adds only: two tables. Generated with `prisma migrate diff` (from the schema
-- before, offline), plus the CHECKs at the end.
-- CreateTable
CREATE TABLE "SupportChat" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "userReadUpTo" TIMESTAMP(3),
    "monitorsReadUpTo" TIMESTAMP(3),
    "doneUpTo" TIMESTAMP(3),
    "doneById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "fromMonitor" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "clientKey" TEXT NOT NULL,
    "pagePath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SupportChat_userId_idx" ON "SupportChat"("userId");

-- CreateIndex
CREATE INDEX "SupportChat_doneById_idx" ON "SupportChat"("doneById");

-- CreateIndex
CREATE UNIQUE INDEX "SupportChat_schoolId_userId_key" ON "SupportChat"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "SupportChat_id_schoolId_key" ON "SupportChat"("id", "schoolId");

-- CreateIndex
CREATE INDEX "SupportMessage_chatId_createdAt_idx" ON "SupportMessage"("chatId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_createdAt_idx" ON "SupportMessage"("createdAt");

-- CreateIndex
CREATE INDEX "SupportMessage_schoolId_idx" ON "SupportMessage"("schoolId");

-- CreateIndex
CREATE INDEX "SupportMessage_senderId_idx" ON "SupportMessage"("senderId");

-- CreateIndex
CREATE UNIQUE INDEX "SupportMessage_chatId_clientKey_key" ON "SupportMessage"("chatId", "clientKey");

-- AddForeignKey
ALTER TABLE "SupportChat" ADD CONSTRAINT "SupportChat_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportChat" ADD CONSTRAINT "SupportChat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportChat" ADD CONSTRAINT "SupportChat_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_chatId_schoolId_fkey" FOREIGN KEY ("chatId", "schoolId") REFERENCES "SupportChat"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Done means up to which message and by whom, or neither.
ALTER TABLE "SupportChat" ADD CONSTRAINT "SupportChat_done_check"
  CHECK (("doneUpTo" IS NULL) = ("doneById" IS NULL));

-- A message has words, and not too many.
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_body_check"
  CHECK (length(trim("body")) > 0 AND length("body") <= 2000);

ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_clientKey_check"
  CHECK (length("clientKey") BETWEEN 8 AND 64);

-- The page is one of the app's school pages, named only on a user's message.
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_pagePath_check"
  CHECK ("pagePath" IS NULL
      OR (NOT "fromMonitor" AND "pagePath" LIKE '/schools/%' AND length("pagePath") <= 300));
