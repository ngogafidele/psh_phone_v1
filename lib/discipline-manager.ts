// Relative imports, and the client passed in, so
// `prisma/verify-discipline-manager.mts` runs the very write
// `setDisciplineManagerAction` makes under plain node.
import type { PrismaClient } from "./generated/prisma/client.ts";

export type DisciplineManagerResult = { ok: true } | { ok: false; error: string };

/**
 * Makes a staff member a Discipline manager, or no longer one (2026-12-16):
 * what an administrator has in Discipline (`managesDiscipline`, lib/staff.ts).
 * Who may call it, administrators and System Monitors, is the action's to
 * decide; this keeps the record in the school and records who changed it and
 * when, on and off alike. No position has it automatically, so none is
 * refused.
 */
export async function setDisciplineManager(
  client: PrismaClient,
  input: { schoolId: string; staffMemberId: string; actorId: string; on: boolean },
): Promise<DisciplineManagerResult> {
  const member = await client.staffMember.findFirst({
    where: { id: input.staffMemberId, schoolId: input.schoolId, deletedAt: null },
    select: { id: true, disciplineManager: true },
  });

  if (!member) {
    return { ok: false, error: "That staff member does not belong to this school." };
  }

  if (member.disciplineManager === input.on) {
    return { ok: true };
  }

  await client.staffMember.update({
    where: { id: member.id },
    data: {
      disciplineManager: input.on,
      disciplineManagerSetAt: new Date(),
      disciplineManagerSetById: input.actorId,
    },
  });

  return { ok: true };
}
