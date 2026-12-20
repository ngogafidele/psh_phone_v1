-- Editing discipline records (2026-10-27). Additive: one new table holding
-- every edit, before and after; no existing row is changed. Records were
-- immutable until now, so there is no history to backfill.

-- CreateTable
CREATE TABLE "DisciplineRecordEdit" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "disciplineRecordId" TEXT NOT NULL,
    "editedById" TEXT NOT NULL,
    "editedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "violationIdBefore" TEXT NOT NULL,
    "violationIdAfter" TEXT NOT NULL,
    "occurredAtBefore" TIMESTAMP(3) NOT NULL,
    "occurredAtAfter" TIMESTAMP(3) NOT NULL,
    "pointsBefore" INTEGER NOT NULL,
    "pointsAfter" INTEGER NOT NULL,
    "notesBefore" TEXT,
    "notesAfter" TEXT,

    CONSTRAINT "DisciplineRecordEdit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DisciplineRecordEdit_schoolId_idx" ON "DisciplineRecordEdit"("schoolId");

-- CreateIndex
CREATE INDEX "DisciplineRecordEdit_disciplineRecordId_editedAt_idx" ON "DisciplineRecordEdit"("disciplineRecordId", "editedAt");

-- CreateIndex
CREATE INDEX "DisciplineRecordEdit_editedById_idx" ON "DisciplineRecordEdit"("editedById");

-- AddForeignKey
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_disciplineRecordId_schoolId_fkey" FOREIGN KEY ("disciplineRecordId", "schoolId") REFERENCES "DisciplineRecord"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_violationIdBefore_schoolId_fkey" FOREIGN KEY ("violationIdBefore", "schoolId") REFERENCES "Violation"("id", "schoolId") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_violationIdAfter_schoolId_fkey" FOREIGN KEY ("violationIdAfter", "schoolId") REFERENCES "Violation"("id", "schoolId") ON DELETE NO ACTION ON UPDATE CASCADE;


-- An edit row exists only when something changed.
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_changed_check" CHECK (
  "violationIdBefore" <> "violationIdAfter"
  OR "occurredAtBefore" <> "occurredAtAfter"
  OR "pointsBefore" <> "pointsAfter"
  OR "notesBefore" IS DISTINCT FROM "notesAfter"
);

-- As DisciplineRecord_pointsDeducted_nonnegative.
ALTER TABLE "DisciplineRecordEdit" ADD CONSTRAINT "DisciplineRecordEdit_points_check" CHECK (
  "pointsBefore" >= 0 AND "pointsAfter" >= 0
);
