-- A school's discipline settings: for now, the red line on a student's term
-- score (2026-11-28). One row per school; no row, or a NULL red line, means
-- the school has none, so existing schools need nothing written.
-- Hand-written from `prisma migrate diff --from-empty`, plus the CHECK.

-- CreateTable
CREATE TABLE "DisciplineSetting" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "redLine" INTEGER,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisciplineSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DisciplineSetting_schoolId_key" ON "DisciplineSetting"("schoolId");

-- CreateIndex
CREATE INDEX "DisciplineSetting_changedById_idx" ON "DisciplineSetting"("changedById");

-- AddForeignKey
ALTER TABLE "DisciplineSetting" ADD CONSTRAINT "DisciplineSetting_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineSetting" ADD CONSTRAINT "DisciplineSetting_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A term score runs from 0 to 40 (DISCIPLINE_STARTING_POINTS), and a student
-- is below the line when under it: 0 would never be crossed, and 40 would be
-- crossed by any deduction. Nullness stated outright, as a CHECK passes NULL.
ALTER TABLE "DisciplineSetting" ADD CONSTRAINT "DisciplineSetting_redLine_range" CHECK (
  "redLine" IS NULL OR ("redLine" >= 1 AND "redLine" <= 39)
);
