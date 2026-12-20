"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { getSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import {
  costSchema,
  revenueSchema,
  updateCostSchema,
  updateRevenueSchema,
} from "@/lib/schemas/finance";
import { toUtcDate } from "@/lib/schemas/students";

/**
 * The System Monitor's finances (2026-10-26): Prime Systems Hub's costs and
 * revenue. Monitors only, checked here: each action is a public endpoint.
 * Every write records who made it (`createdById`, then `updatedById`);
 * removing is soft (`deletedAt`, `deletedById`), so a removed entry leaves
 * every figure but is kept.
 */

export type FinanceResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const MONITORS_ONLY = "Only a System Monitor can manage the system's finances.";

function invalid(error: z.ZodError<unknown>): FinanceResult {
  return {
    ok: false,
    error: "Check the highlighted fields.",
    fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
  };
}

function done(): FinanceResult {
  revalidatePath("/system/finances");
  return { ok: true };
}

/** The school a payment names, if it names one that exists. */
async function schoolFor(schoolId: string | undefined) {
  if (!schoolId) return { ok: true as const, id: null };
  const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true } });
  return school ? { ok: true as const, id: school.id } : { ok: false as const };
}

const costData = (data: z.infer<typeof costSchema>) => ({
  name: data.name,
  amount: data.amount,
  frequency: data.frequency,
  category: data.category,
  startDate: toUtcDate(data.startDate),
  endDate: data.endDate ? toUtcDate(data.endDate) : null,
  notes: data.notes ?? null,
});

export async function createCostAction(formData: FormData): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = costSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  await prisma.systemCost.create({
    data: { ...costData(parsed.data), createdById: monitor.id, updatedById: monitor.id },
  });
  return done();
}

export async function updateCostAction(formData: FormData): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = updateCostSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  const { count } = await prisma.systemCost.updateMany({
    where: { id: parsed.data.costId, deletedAt: null },
    data: { ...costData(parsed.data), updatedById: monitor.id },
  });
  if (count === 0) return { ok: false, error: "That cost was not found." };
  return done();
}

export async function removeCostAction(costId: string): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const { count } = await prisma.systemCost.updateMany({
    where: { id: costId, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: monitor.id },
  });
  if (count === 0) return { ok: false, error: "That cost was not found." };
  return done();
}

export async function createRevenueAction(formData: FormData): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = revenueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  const school = await schoolFor(parsed.data.schoolId);
  if (!school.ok) return { ok: false, error: "That school was not found.", fieldErrors: { schoolId: ["Choose a school from the list."] } };

  await prisma.systemRevenue.create({
    data: {
      amount: parsed.data.amount,
      receivedOn: toUtcDate(parsed.data.receivedOn),
      description: parsed.data.description,
      category: parsed.data.category,
      schoolId: school.id,
      createdById: monitor.id,
      updatedById: monitor.id,
    },
  });
  return done();
}

export async function updateRevenueAction(formData: FormData): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const parsed = updateRevenueSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return invalid(parsed.error);

  const school = await schoolFor(parsed.data.schoolId);
  if (!school.ok) return { ok: false, error: "That school was not found.", fieldErrors: { schoolId: ["Choose a school from the list."] } };

  const { count } = await prisma.systemRevenue.updateMany({
    where: { id: parsed.data.revenueId, deletedAt: null },
    data: {
      amount: parsed.data.amount,
      receivedOn: toUtcDate(parsed.data.receivedOn),
      description: parsed.data.description,
      category: parsed.data.category,
      schoolId: school.id,
      updatedById: monitor.id,
    },
  });
  if (count === 0) return { ok: false, error: "That payment was not found." };
  return done();
}

export async function removeRevenueAction(revenueId: string): Promise<FinanceResult> {
  const monitor = await getSystemMonitor();
  if (!monitor) return { ok: false, error: MONITORS_ONLY };

  const { count } = await prisma.systemRevenue.updateMany({
    where: { id: revenueId, deletedAt: null },
    data: { deletedAt: new Date(), deletedById: monitor.id },
  });
  if (count === 0) return { ok: false, error: "That payment was not found." };
  return done();
}
