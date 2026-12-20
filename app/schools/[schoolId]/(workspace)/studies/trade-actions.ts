"use server";

import { revalidatePath } from "next/cache";
import type { z } from "zod";

import { getFeatureAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { canManageStudies } from "@/lib/queries/staff";
import { confirmsName } from "@/lib/reclassify";
import {
  deleteTradeSchema,
  toggleTradeSchema,
  tradeSchema,
  updateTradeSchema,
} from "@/lib/schemas/studies";
import { deleteTrade, tradeImpactKey, type TradeDeleteImpact } from "@/lib/trade-delete";

/**
 * A TVET school's trades (2026-12-09): added, renamed, switched off or on,
 * and (2026-12-11) deleted with their own modules, by administrators, System
 * Monitors and the Director of Studies, the same people who manage modules.
 * Only a TVET school has trades.
 */

export type TradeActionResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

const GENERIC_DENIAL = "You do not have access to this school.";

async function tradeManager(schoolId: string) {
  const access = await getFeatureAccess(schoolId, "studies");

  if (!access) {
    return { ok: false as const, error: GENERIC_DENIAL };
  }

  if (access.school.category !== SchoolCategory.TVET) {
    return { ok: false as const, error: "Only a TVET school has trades." };
  }

  if (!(await canManageStudies(access))) {
    return {
      ok: false as const,
      error: "Only a school administrator or the Director of Studies can manage trades.",
    };
  }

  return { ok: true as const, access };
}

function fieldErrorsOf(error: z.ZodError<unknown>) {
  return error.flatten().fieldErrors as Record<string, string[]>;
}

function duplicateTrade(error: unknown): TradeActionResult | null {
  if (isUniqueViolation(error, "Trade_schoolId_code_key")) {
    return {
      ok: false,
      error: "Another trade already uses that code.",
      fieldErrors: { code: ["That code is already in use."] },
    };
  }

  if (isUniqueViolation(error, "Trade_schoolId_name_key")) {
    return {
      ok: false,
      error: "This school already has a trade with that name.",
      fieldErrors: { name: ["That name is already in use."] },
    };
  }

  return null;
}

function revalidateTrades(schoolId: string) {
  revalidatePath(`/schools/${schoolId}/studies`, "layout");
  // Levels (classes) choose a trade on the Students pages.
  revalidatePath(`/schools/${schoolId}/students`, "layout");
  revalidatePath(`/schools/${schoolId}/staff`, "layout");
  revalidatePath(`/schools/${schoolId}/timetable`, "layout");
}

export async function createTradeAction(
  schoolId: string,
  formData: FormData,
): Promise<TradeActionResult> {
  const gate = await tradeManager(schoolId);
  if (!gate.ok) return gate;

  const parsed = tradeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  try {
    await prisma.trade.create({ data: { schoolId: gate.access.school.id, ...parsed.data } });
  } catch (error) {
    const duplicate = duplicateTrade(error);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateTrades(gate.access.school.id);
  return { ok: true };
}

export async function updateTradeAction(
  schoolId: string,
  formData: FormData,
): Promise<TradeActionResult> {
  const gate = await tradeManager(schoolId);
  if (!gate.ok) return gate;

  const parsed = updateTradeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "Check the highlighted fields.", fieldErrors: fieldErrorsOf(parsed.error) };
  }

  const { tradeId, ...data } = parsed.data;

  try {
    const { count } = await prisma.trade.updateMany({
      where: { id: tradeId, schoolId: gate.access.school.id },
      data,
    });

    if (count === 0) {
      return { ok: false, error: "That trade does not belong to this school." };
    }
  } catch (error) {
    const duplicate = duplicateTrade(error);
    if (duplicate) return duplicate;
    throw error;
  }

  revalidateTrades(gate.access.school.id);
  return { ok: true };
}

/**
 * Switches a trade off or back on. An off trade is no longer offered for new
 * levels or modules; those that already have it keep it.
 */
export async function toggleTradeAction(
  schoolId: string,
  formData: FormData,
): Promise<TradeActionResult> {
  const gate = await tradeManager(schoolId);
  if (!gate.ok) return gate;

  const parsed = toggleTradeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "That trade could not be identified." };
  }

  const { count } = await prisma.trade.updateMany({
    where: { id: parsed.data.tradeId, schoolId: gate.access.school.id },
    data: { isActive: parsed.data.active },
  });

  if (count === 0) {
    return { ok: false, error: "That trade does not belong to this school." };
  }

  revalidateTrades(gate.access.school.id);
  return { ok: true };
}

export type DeleteTradeResult =
  | { ok: true; tradeName: string; deleted: TradeDeleteImpact }
  | {
      ok: false;
      error: string;
      /** Set when the person must confirm: what would be deleted. */
      confirm?: { tradeName: string; impact: TradeDeleteImpact; impactKey: string };
    };

/**
 * Deletes a trade with its own modules, and their marks, re-assessments,
 * teaching posts and lessons; its levels are kept without it
 * (`deleteTrade`, lib/trade-delete.ts). The first call answers with the
 * counts; the delete is made by a second call carrying the trade's name and
 * those same counts.
 */
export async function deleteTradeAction(
  schoolId: string,
  formData: FormData,
): Promise<DeleteTradeResult> {
  const gate = await tradeManager(schoolId);
  if (!gate.ok) return gate;

  const parsed = deleteTradeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: "That trade could not be identified." };
  }

  const outcome = await deleteTrade(prisma, {
    schoolId: gate.access.school.id,
    tradeId: parsed.data.tradeId,
    confirmName: parsed.data.confirmName,
    confirmedImpact: parsed.data.confirmedImpact,
  });

  if (!outcome.ok) {
    if (outcome.reason === "not-found") {
      return { ok: false, error: "That trade does not belong to this school." };
    }

    const typedSomething = Boolean(parsed.data.confirmName);

    return {
      ok: false,
      error: !typedSomething
        ? "Deleting a trade deletes data. Check what will go, then confirm."
        : confirmsName(parsed.data.confirmName, outcome.tradeName)
          ? "What this deletes has changed since you looked. Check it again."
          : "Type the trade's name exactly as shown to confirm.",
      confirm: {
        tradeName: outcome.tradeName,
        impact: outcome.impact,
        impactKey: tradeImpactKey(outcome.impact),
      },
    };
  }

  revalidateTrades(gate.access.school.id);
  return { ok: true, tradeName: outcome.tradeName, deleted: outcome.deleted };
}
