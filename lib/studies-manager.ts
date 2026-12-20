// Relative imports, and the client passed in, so
// `prisma/verify-studies-manager.mts` runs the very write
// `setStudiesManagerAction` makes under plain node.
import type { PrismaClient } from "./generated/prisma/client.ts";
import { StaffPosition } from "./generated/prisma/enums.ts";

export type StudiesManagerResult = { ok: true } | { ok: false; error: string };

/**
 * Makes a staff member a Studies manager, or no longer one (2026-12-16): what
 * the DOS has by position (`managesStudies`, lib/staff.ts). Who may call it,
 * administrators and System Monitors, is the action's to decide; this keeps
 * the record in the school, refuses the DOS, and records who changed it and
 * when, on and off alike.
 */
export async function setStudiesManager(
  client: PrismaClient,
  input: { schoolId: string; staffMemberId: string; actorId: string; on: boolean },
): Promise<StudiesManagerResult> {
  const member = await client.staffMember.findFirst({
    where: { id: input.staffMemberId, schoolId: input.schoolId, deletedAt: null },
    select: { id: true, position: true, studiesManager: true },
  });

  if (!member) {
    return { ok: false, error: "That staff member does not belong to this school." };
  }

  if (member.position === StaffPosition.DOS) {
    return {
      ok: false,
      error: "The Director of Studies manages Studies already, by their position.",
    };
  }

  if (member.studiesManager === input.on) {
    return { ok: true };
  }

  await client.staffMember.update({
    where: { id: member.id },
    data: {
      studiesManager: input.on,
      studiesManagerSetAt: new Date(),
      studiesManagerSetById: input.actorId,
    },
  });

  return { ok: true };
}
