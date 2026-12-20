"use server";

import { revalidatePath } from "next/cache";

import { getFeatureAccess } from "@/lib/authz";
import { TRANSACTION_OPTIONS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import { moduleWeight } from "@/lib/modules";
import { isUniqueViolation } from "@/lib/prisma-errors";
import { canManageStudies } from "@/lib/queries/staff";
import {
  alreadyAdded,
  findRtbTrade,
  matchSchoolTrade,
  parseRtbLevel,
  rtbChoices,
  type RtbChoice,
} from "@/lib/rtb-list";
import { addFromRtbSchema, rtbLevelSchema, type AddFromRtbInput } from "@/lib/schemas/studies";

/**
 * "Add from the RTB list" (TVET Studies stage 4, 2026-12-09): a TVET
 * school's managers (administrators, System Monitors, the Director of
 * Studies) pick a trade and an RTQF level from RTB's list and tick modules.
 * The trade is the school's own of the same name, or is added with its sector
 * and code; each module becomes an ordinary module of the level, with its
 * code, title, kind and credits (weight = credits x 10). Modules the school
 * already has there, by code or title, are left alone.
 */

export type RtbLevelView = {
  choices: (RtbChoice & { added: boolean })[];
  /** The school's trade of that name, if it has one. */
  schoolTrade: { name: string; isActive: boolean } | null;
};

export type RtbActionResult<T> = ({ ok: true } & T) | { ok: false; error: string };

const GENERIC_DENIAL = "You do not have access to this school.";
const CHANGED = "That trade or level is not on the RTB list. Reload the page and try again.";

async function manager(schoolId: string) {
  const access = await getFeatureAccess(schoolId, "studies");
  if (!access) return { ok: false as const, error: GENERIC_DENIAL };
  if (access.school.category !== SchoolCategory.TVET) {
    return { ok: false as const, error: "Only a TVET school adds modules from the RTB list." };
  }
  if (!(await canManageStudies(access))) {
    return { ok: false as const, error: "Only a school administrator or the Director of Studies can add modules." };
  }
  return { ok: true as const, access };
}

/** The school's trades, and its modules at the level: the trade's and the shared ones. */
async function schoolSide(schoolId: string, levelName: string, tradeName: string) {
  const trades = await prisma.trade.findMany({
    where: { schoolId },
    select: { id: true, name: true, isActive: true },
  });
  const trade = matchSchoolTrade(tradeName, trades);
  const modules = await prisma.subject.findMany({
    where: { schoolId, level: levelName, OR: [{ tradeId: null }, ...(trade ? [{ tradeId: trade.id }] : [])] },
    select: { code: true, name: true, tradeId: true },
  });
  return {
    trade,
    shared: modules.filter((module) => module.tradeId === null),
    own: trade ? modules.filter((module) => module.tradeId === trade.id) : [],
  };
}

/** What the RTB list offers a trade at a level, each marked when the school already has it. */
export async function loadRtbLevelAction(
  schoolId: string,
  input: { trade: string; level: string },
): Promise<RtbActionResult<RtbLevelView>> {
  const gate = await manager(schoolId);
  if (!gate.ok) return gate;

  const parsed = rtbLevelSchema.safeParse(input);
  const trade = parsed.success ? findRtbTrade(parsed.data.trade) : null;
  const level = parsed.success ? parseRtbLevel(parsed.data.level) : null;
  if (!trade || !level || !trade.levels[level]) return { ok: false, error: CHANGED };

  const side = await schoolSide(gate.access.school.id, `Level ${level}`, trade.name);
  return {
    ok: true,
    schoolTrade: side.trade ? { name: side.trade.name, isActive: side.trade.isActive } : null,
    choices: rtbChoices(trade, level).map((choice) => ({
      ...choice,
      added: alreadyAdded(choice, choice.kind === "COMPLEMENTARY" ? side.shared : side.own),
    })),
  };
}

/** Adds the ticked modules, and the trade when the school does not have it yet. */
export async function addFromRtbAction(
  schoolId: string,
  input: AddFromRtbInput,
): Promise<RtbActionResult<{ added: number; skipped: number; tradeAdded: boolean; tradeName: string }>> {
  const gate = await manager(schoolId);
  if (!gate.ok) return gate;
  const school = gate.access.school;

  const parsed = addFromRtbSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? CHANGED };

  const trade = findRtbTrade(parsed.data.trade);
  const level = parseRtbLevel(parsed.data.level);
  if (!trade || !level || !trade.levels[level]) return { ok: false, error: CHANGED };

  const choices = rtbChoices(trade, level);
  const ticked = new Set(parsed.data.keys);
  const picked = choices.filter((choice) => ticked.has(choice.key));
  if (picked.length !== ticked.size) return { ok: false, error: CHANGED };

  const levelName = `Level ${level}`;
  const side = await schoolSide(school.id, levelName, trade.name);
  if (side.trade && !side.trade.isActive) {
    return {
      ok: false,
      error: `This school's trade "${side.trade.name}" is switched off. Switch it on under Trades first.`,
    };
  }

  const fresh = picked.filter(
    (choice) => !alreadyAdded(choice, choice.kind === "COMPLEMENTARY" ? side.shared : side.own),
  );
  const needsTrade = fresh.some((choice) => choice.kind !== "COMPLEMENTARY");

  let tradeAdded = false;
  try {
    await prisma.$transaction(async (tx) => {
      let tradeId = side.trade?.id ?? null;

      if (!tradeId && needsTrade) {
        // RTB's code, unless another of the school's trades already has it.
        const codeTaken = trade.code
          ? (await tx.trade.count({ where: { schoolId: school.id, code: trade.code } })) > 0
          : false;
        const created = await tx.trade.create({
          data: { schoolId: school.id, name: trade.name, sector: trade.sector, code: codeTaken ? null : trade.code },
          select: { id: true },
        });
        tradeId = created.id;
        tradeAdded = true;
      }

      if (fresh.length > 0) {
        await tx.subject.createMany({
          data: fresh.map((choice) => {
            const shared = choice.kind === "COMPLEMENTARY";
            return {
              schoolId: school.id,
              level: levelName,
              name: choice.name,
              code: choice.code,
              kind: choice.kind,
              credits: choice.credits,
              maxMarks: moduleWeight(choice.credits),
              tradeId: shared ? null : tradeId,
              // Derived from the verified school, never accepted from the client.
              tradeSchoolId: shared ? null : school.id,
            };
          }),
        });
      }
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (
      isUniqueViolation(error, "Subject_schoolId_level_code_key") ||
      isUniqueViolation(error, "Subject_schoolId_level_name_key") ||
      isUniqueViolation(error, "Trade_schoolId_name_key")
    ) {
      return { ok: false, error: "Someone added some of these at the same moment. Reload the page and try again." };
    }
    throw error;
  }

  revalidatePath(`/schools/${school.id}/studies`, "layout");
  revalidatePath(`/schools/${school.id}/students`, "layout");
  revalidatePath(`/schools/${school.id}/staff`, "layout");
  revalidatePath(`/schools/${school.id}/timetable`, "layout");

  return {
    ok: true,
    added: fresh.length,
    skipped: picked.length - fresh.length,
    tradeAdded,
    tradeName: side.trade?.name ?? trade.name,
  };
}
