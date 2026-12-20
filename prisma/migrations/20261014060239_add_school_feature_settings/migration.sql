-- CreateTable
CREATE TABLE "SchoolFeatureSetting" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolFeatureSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SchoolFeatureSetting_changedById_idx" ON "SchoolFeatureSetting"("changedById");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolFeatureSetting_schoolId_feature_key" ON "SchoolFeatureSetting"("schoolId", "feature");

-- AddForeignKey
ALTER TABLE "SchoolFeatureSetting" ADD CONSTRAINT "SchoolFeatureSetting_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolFeatureSetting" ADD CONSTRAINT "SchoolFeatureSetting_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
