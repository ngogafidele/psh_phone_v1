"use server";

import { revalidatePath } from "next/cache";

import { getSystemMonitor } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { SmsCreditRequestStatus } from "@/lib/generated/prisma/enums";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { configuredProviders, SMS_PROVIDER_LABELS } from "@/lib/messaging";
import { reduceCredits } from "@/lib/messaging/wallet";
import {
  creditAllocationSchema,
  creditDecisionSchema,
  creditReductionSchema,
} from "@/lib/schemas/messaging";

export type DecideCreditRequestResult =
  | { ok: true; decision: "approve" | "reject"; granted: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Approves (possibly a different amount) or rejects a school's request for
 * SMS. Approval is what fills a wallet: the balance is derived from approved
 * requests, so there is nothing else to update.
 *
 * Final and first-come: the write only matches a request that is still
 * PENDING, so two monitors deciding at once cannot both grant it.
 */
export async function decideCreditRequestAction(
  formData: FormData,
): Promise<DecideCreditRequestResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can decide message requests." };
  }

  const parsed = creditDecisionSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const input = parsed.data;
  const decided = { decidedById: monitor.id, decidedAt: new Date() };

  const { count } = await prisma.smsCreditRequest.updateMany({
    where: { id: input.requestId, status: SmsCreditRequestStatus.PENDING },
    data:
      input.decision === "approve"
        ? {
            ...decided,
            status: SmsCreditRequestStatus.APPROVED,
            approvedQuantity: input.approvedQuantity,
            decisionNote: input.decisionNote ?? null,
          }
        : {
            ...decided,
            status: SmsCreditRequestStatus.REJECTED,
            decisionNote: input.decisionNote,
          },
  });

  if (count === 0) {
    return {
      ok: false,
      error: "That request has already been decided, or no longer exists.",
    };
  }

  const request = await prisma.smsCreditRequest.findUnique({
    where: { id: input.requestId },
    select: { schoolId: true },
  });

  revalidatePath("/system");
  if (request) {
    revalidatePath(`/schools/${request.schoolId}`, "layout");
  }

  return {
    ok: true,
    decision: input.decision,
    granted: input.decision === "approve" ? input.approvedQuantity : 0,
  };
}

export type AllocateCreditResult =
  | { ok: true; schoolName: string; granted: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Puts SMS in a school's wallet without waiting for the school to ask.
 *
 * Written as a request that is already approved, with the monitor as both
 * requester and decider, so the wallet counts it exactly as it counts an
 * approval. A pending request from the school is left alone: it is still the
 * school's question, and the monitor answers it separately.
 */
export async function allocateCreditAction(
  formData: FormData,
): Promise<AllocateCreditResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can allocate messages." };
  }

  const parsed = creditAllocationSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const input = parsed.data;

  const school = await prisma.school.findUnique({
    where: { id: input.schoolId },
    select: { id: true, name: true },
  });

  if (!school) {
    return {
      ok: false,
      error: "That school no longer exists.",
      fieldErrors: { schoolId: ["Choose a school."] },
    };
  }

  await prisma.smsCreditRequest.create({
    data: {
      schoolId: school.id,
      isAllocation: true,
      status: SmsCreditRequestStatus.APPROVED,
      requestedQuantity: input.quantity,
      approvedQuantity: input.quantity,
      requestedById: monitor.id,
      decidedById: monitor.id,
      decidedAt: new Date(),
      decisionNote: input.note ?? null,
    },
  });

  revalidatePath("/system");
  revalidatePath(`/schools/${school.id}`, "layout");

  return { ok: true, schoolName: school.name, granted: input.quantity };
}

export type ReduceCreditResult =
  | { ok: true; schoolName: string; removed: number; balanceAfter: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/**
 * Takes unused SMS back out of a school's wallet — the reverse of an
 * allocation, and recorded the same way, so the school sees it in its history
 * with the monitor's reason. Never more than the wallet holds: what has been
 * spent, or is being sent, stays spent.
 */
export async function reduceCreditAction(
  formData: FormData,
): Promise<ReduceCreditResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can reduce messages." };
  }

  const parsed = creditReductionSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const input = parsed.data;

  const school = await prisma.school.findUnique({
    where: { id: input.schoolId },
    select: { id: true, name: true },
  });

  if (!school) {
    return {
      ok: false,
      error: "That school no longer exists.",
      fieldErrors: { schoolId: ["Choose a school."] },
    };
  }

  const outcome = await prisma.$transaction(
    (tx) =>
      reduceCredits(tx, {
        schoolId: school.id,
        quantity: input.quantity,
        monitorId: monitor.id,
        note: input.note,
      }),
    TRANSACTION_OPTIONS,
  );

  if (!outcome.ok) {
    return { ok: false, error: outcome.error, fieldErrors: { quantity: [outcome.error] } };
  }

  revalidatePath("/system");
  revalidatePath(`/schools/${school.id}`, "layout");

  return {
    ok: true,
    schoolName: school.name,
    removed: input.quantity,
    balanceAfter: outcome.balanceAfter,
  };
}

// ---------------------------------------------------------------------------
// SMS provider
// ---------------------------------------------------------------------------

export type SetSmsProviderResult = { ok: true; label: string } | { ok: false; error: string };

/**
 * Chooses the provider new SMS go through (2026-11-03). Only a configured one:
 * a provider without credentials would fail every send. Messages already sent
 * stay with their own provider for delivery checks. Takes effect with the next
 * send; a broadcast already sending finishes on the provider it started with.
 */
export async function setSmsProviderAction(provider: string): Promise<SetSmsProviderResult> {
  const monitor = await getSystemMonitor();

  if (!monitor) {
    return { ok: false, error: "Only a System Monitor can switch the SMS provider." };
  }

  const chosen = configuredProviders().find((kind) => kind === provider);

  if (!chosen) {
    return {
      ok: false,
      error: "That provider is not set up on this server, so it cannot send. Add its credentials first.",
    };
  }

  await prisma.smsProviderSetting.upsert({
    where: { id: 1 },
    create: { id: 1, provider: chosen, changedById: monitor.id },
    update: { provider: chosen, changedById: monitor.id },
  });

  revalidatePath("/system");

  return { ok: true, label: SMS_PROVIDER_LABELS[chosen] };
}
