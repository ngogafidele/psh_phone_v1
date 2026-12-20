"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { getSystemMonitor } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { isBudgetPeriod, periodFromSlug, periodKey } from "@/lib/finance";
import { findCopySource } from "@/lib/queries/finance";
import { budgetLineSchema, updateBudgetLineSchema } from "@/lib/schemas/finance";

/**
 * Budgets in the System Monitor's finances (2026-11-16): a period's planned
 * costs and expected revenue, line by line. Monitors only, checked here: each
 * action is a public endpoint. Lines are always editable, past periods
 * included (the user's choice), so every change writes a
 * `SystemBudgetLineChange` in the same transaction: the line as it stood
 * after, who, and when. Removing is soft.
 */

export type BudgetResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const MONITORS_ONLY = "Only a System Monitor can manage budgets.";
const NOT_FOUND = "That budget line was not found. It may have been removed.";

function invalid(error: z.ZodError<unknown>): BudgetResult {
  return {
    ok: false,
    error: "Check the highlighted fields.",
    fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
  };
}

function done(): BudgetResult {
  // The Finances page shows each period's budget too.
  revalidatePath("/system/finances", "layout");
  return { ok: true };
}

/** The school a revenue line names, if it names one that exists. */
async function schoolFor(schoolId: string | undefined) {
  if (!schoolId) return { ok: true as const, id: null };
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } });
  return school ? { ok: true as const, id: school.id } : { ok: false as const };
}

const NO_SCHOOL: BudgetResult = {
  ok: false,
  error: "That school was not found.",
  fieldErrors: { schoolId: ["Choose a school from the list."] },
};

export async function createBudgetLineAction(formData: FormData): Promise<BudgetResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = budgetLineSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  const period = periodFromSlug(parsed.data.period);
  if (!period || !isBudgetPeriod(period)) {
    return { ok: false, error: "Budgets can be made from Sep–Dec 2026 up to a year ahead." };
  }

  const school = await schoolFor(parsed.data.kind === "REVENUE" ? parsed.data.schoolId : undefined);
  if (!school.ok) return NO_SCHOOL;

  const values = {
    category: parsed.data.category,
    description: parsed.data.description ?? null,
    amount: parsed.data.amount,
    schoolId: school.id,
  };

  // One statement: the line and its first history row together.
  await prisma.systemBudgetLine.create({
    data: {
      ...values,
      startYear: period.startYear,
      part: period.part,
      kind: parsed.data.kind,
      createdById: monitor.id,
      updatedById: monitor.id,
      changes: { create: { ...values, action: "CREATED", changedById: monitor.id } },
    },
  });
  return done();
}

export async function updateBudgetLineAction(formData: FormData): Promise<BudgetResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = updateBudgetLineSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  const line = await prisma.systemBudgetLine.findFirst({
    where: { id: parsed.data.lineId, deletedAt: null },
    select: { id: true, kind: true, category: true, description: true, amount: true, schoolId: true, updatedAt: true },
  });
  if (!line) return { ok: false, error: NOT_FOUND };

  if (line.kind === "COST" && parsed.data.schoolId) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: { schoolId: ["Only expected revenue names a school."] } };
  }
  const school = await schoolFor(line.kind === "REVENUE" ? parsed.data.schoolId : undefined);
  if (!school.ok) return NO_SCHOOL;

  const values = {
    category: parsed.data.category,
    description: parsed.data.description ?? null,
    amount: parsed.data.amount,
    schoolId: school.id,
  };
  const unchanged =
    values.category === line.category &&
    values.description === line.description &&
    values.amount === line.amount &&
    values.schoolId === line.schoolId;
  if (unchanged) return { ok: false, error: "Nothing was changed." };

  // Conditional on the line being as it was read, so two monitors editing it
  // at once cannot each believe their change stands.
  const saved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.systemBudgetLine.updateMany({
      where: { id: line.id, deletedAt: null, updatedAt: line.updatedAt },
      data: { ...values, updatedById: monitor.id },
    });
    if (count === 0) return false;
    await tx.systemBudgetLineChange.create({
      data: { ...values, lineId: line.id, action: "UPDATED", changedById: monitor.id },
    });
    return true;
  }, TRANSACTION_OPTIONS);

  if (!saved) return { ok: false, error: "Someone else changed or removed this line just now. Look again and retry." };
  return done();
}

export async function removeBudgetLineAction(lineId: string): Promise<BudgetResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };
  if (typeof lineId !== "string" || lineId.length === 0) return { ok: false, error: NOT_FOUND };

  const removed = await prisma.$transaction(async (tx) => {
    const { count } = await tx.systemBudgetLine.updateMany({
      where: { id: lineId, deletedAt: null },
      data: { deletedAt: new Date(), deletedById: monitor.id },
    });
    if (count === 0) return false;
    const line = await tx.systemBudgetLine.findUniqueOrThrow({
      where: { id: lineId },
      select: { category: true, description: true, amount: true, schoolId: true },
    });
    await tx.systemBudgetLineChange.create({
      data: { ...line, lineId, action: "REMOVED", changedById: monitor.id },
    });
    return true;
  }, TRANSACTION_OPTIONS);

  if (!removed) return { ok: false, error: NOT_FOUND };
  return done();
}

/** Advisory-lock namespace for copying into a budget (one lock per period). */
const COPY_LOCK = 881_116;

/**
 * Copies the nearest earlier budget's lines into an empty one (stage 2,
 * 2026-11-16): kind, category, details, amount and school, each line with its
 * own CREATED history row. Only into a budget with no lines, so nothing is
 * duplicated; the confirmed source and line count must still hold, or the
 * monitor is asked again. Under a per-period advisory lock, so two presses
 * cannot both copy. A single line added in the same instant is not under the
 * lock and would simply sit beside the copy.
 */
export async function copyBudgetAction(formData: FormData): Promise<BudgetResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const target = periodFromSlug(String(formData.get("period") ?? ""));
  if (!target || !isBudgetPeriod(target)) {
    return { ok: false, error: "Budgets can be made from Sep–Dec 2026 up to a year ahead." };
  }
  const expectedSource = String(formData.get("source") ?? "");
  const expectedLines = Number(formData.get("lines"));

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${COPY_LOCK}::int, ${periodKey(target)}::int)`;

    const existing = await tx.systemBudgetLine.count({
      where: { deletedAt: null, startYear: target.startYear, part: target.part },
    });
    if (existing > 0) return "not-empty" as const;

    const source = await findCopySource(target, tx);
    if (!source || source.slug !== expectedSource || source.lines !== expectedLines) return "changed" as const;

    const from = periodFromSlug(source.slug)!;
    const lines = await tx.systemBudgetLine.findMany({
      where: { deletedAt: null, startYear: from.startYear, part: from.part },
      orderBy: { createdAt: "asc" },
      select: { kind: true, category: true, description: true, amount: true, schoolId: true },
    });

    const created = await tx.systemBudgetLine.createManyAndReturn({
      data: lines.map((line) => ({
        ...line,
        startYear: target.startYear,
        part: target.part,
        createdById: monitor.id,
        updatedById: monitor.id,
      })),
      select: { id: true, category: true, description: true, amount: true, schoolId: true },
    });
    await tx.systemBudgetLineChange.createMany({
      data: created.map(({ id, ...values }) => ({ ...values, lineId: id, action: "CREATED" as const, changedById: monitor.id })),
    });
    return "copied" as const;
  }, TRANSACTION_OPTIONS);

  if (outcome === "not-empty") return { ok: false, error: "This budget already has lines, so nothing was copied." };
  if (outcome === "changed") {
    return { ok: false, error: "The budget to copy from changed just now. Look again and retry." };
  }
  return done();
}
