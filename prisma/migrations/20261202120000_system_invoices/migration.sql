-- Invoices Prime Systems Hub gives schools (decided with the user 2026-12-02):
-- typed lines, a number per calendar year (PSH-INV-2026-0001), issue and due
-- dates, an optional term, and whether it was paid. Always editable, every
-- change kept in SystemInvoiceChange. The total and the status are derived.
--
-- Adds only: one enum and three tables. Generated with `prisma migrate diff`
-- (from the schema before, offline), plus the CHECKs at the end.
-- CreateEnum
CREATE TYPE "InvoiceChangeAction" AS ENUM ('CREATED', 'UPDATED', 'PAID', 'UNPAID', 'REMOVED');

-- CreateTable
CREATE TABLE "SystemInvoice" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "termId" TEXT,
    "termSchoolId" TEXT,
    "issuedOn" TIMESTAMP(3) NOT NULL,
    "dueOn" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "paidOn" TIMESTAMP(3),
    "paidMarkedById" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemInvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,

    CONSTRAINT "SystemInvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemInvoiceChange" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "action" "InvoiceChangeAction" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changedById" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemInvoiceChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SystemInvoice_schoolId_deletedAt_idx" ON "SystemInvoice"("schoolId", "deletedAt");

-- CreateIndex
CREATE INDEX "SystemInvoice_deletedAt_issuedOn_idx" ON "SystemInvoice"("deletedAt", "issuedOn");

-- CreateIndex
CREATE UNIQUE INDEX "SystemInvoice_year_sequence_key" ON "SystemInvoice"("year", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "SystemInvoiceLine_invoiceId_position_key" ON "SystemInvoiceLine"("invoiceId", "position");

-- CreateIndex
CREATE INDEX "SystemInvoiceChange_invoiceId_changedAt_idx" ON "SystemInvoiceChange"("invoiceId", "changedAt");

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_termId_termSchoolId_fkey" FOREIGN KEY ("termId", "termSchoolId") REFERENCES "Term"("id", "schoolId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_paidMarkedById_fkey" FOREIGN KEY ("paidMarkedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoiceLine" ADD CONSTRAINT "SystemInvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SystemInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoiceChange" ADD CONSTRAINT "SystemInvoiceChange_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SystemInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemInvoiceChange" ADD CONSTRAINT "SystemInvoiceChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- A number is a year and a sequence within it, from 1.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_number_check"
  CHECK ("year" BETWEEN 2000 AND 2100 AND "sequence" BETWEEN 1 AND 9999);

-- Due on or after the day it was issued.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_dates_check"
  CHECK ("dueOn" >= "issuedOn");

-- The term is the invoice's own school's: both set, and the copy is the
-- school, or neither. Stated with IS NOT NULL: a CHECK passes on NULL.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_term_school_check"
  CHECK (("termId" IS NULL AND "termSchoolId" IS NULL)
      OR ("termId" IS NOT NULL AND "termSchoolId" IS NOT NULL AND "termSchoolId" = "schoolId"));

-- Paid means both when and who said so, or neither.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_paid_check"
  CHECK (("paidOn" IS NULL) = ("paidMarkedById" IS NULL));

-- Removed means both who and when, or neither.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_deleted_check"
  CHECK (("deletedAt" IS NULL) = ("deletedById" IS NULL));

-- Notes are optional, but never blank, and short.
ALTER TABLE "SystemInvoice" ADD CONSTRAINT "SystemInvoice_notes_check"
  CHECK ("notes" IS NULL OR (length(trim("notes")) > 0 AND length("notes") <= 300));

-- A line: words, at least one of it, at a price of whole francs (0 for
-- something included at no charge).
ALTER TABLE "SystemInvoiceLine" ADD CONSTRAINT "SystemInvoiceLine_values_check"
  CHECK (length(trim("description")) > 0 AND length("description") <= 120
     AND "quantity" BETWEEN 1 AND 100000
     AND "unitPrice" BETWEEN 0 AND 2000000000
     AND "position" >= 1);
