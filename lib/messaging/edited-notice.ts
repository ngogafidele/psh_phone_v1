import type { SchoolAccess } from "@/lib/authz";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { composeEditedNotice } from "@/lib/messaging/templates";
import { getContactPhone } from "@/lib/queries/schools";
import { canManageDiscipline } from "@/lib/queries/staff";

/** Which feature a text belongs to: it decides who may change it. */
export type NoticeFeature = "discipline" | "permissions";

/**
 * Whether this user may see and change a text before it goes (2026-10-30):
 * administrators and System Monitors, and for a discipline text a Discipline
 * manager too (2026-12-16).
 */
export async function canEditNotices(access: SchoolAccess, feature: NoticeFeature) {
  if (access.role !== SchoolRole.STAFF) {
    return true;
  }

  return feature === "discipline" && (await canManageDiscipline(access));
}

/**
 * The text an administrator wrote instead of the standard one, read from a
 * form's `smsBody` (2026-10-30). Absent means the standard text. Present, it
 * must come from an administrator or a System Monitor, and is composed and
 * checked on the server: folded, the sender's number added as the last line,
 * at most 3 SMS. Callers check it before saving anything, so a refused text
 * never leaves a half-done action behind.
 *
 * The sender is whoever is recorded as sending it: this user, or for a resend
 * the original sender (`senderId`, 2026-11-03), whose number every attempt
 * carries.
 */
export async function readEditedNotice(
  access: SchoolAccess,
  feature: NoticeFeature,
  value: FormDataEntryValue | null | undefined,
  senderId: string = access.user.id,
): Promise<{ ok: true; body: string | undefined } | { ok: false; error: string }> {
  if (typeof value !== "string") {
    return { ok: true, body: undefined };
  }

  if (!(await canEditNotices(access, feature))) {
    return {
      ok: false,
      error:
        feature === "discipline"
          ? "Only a school administrator or a Discipline manager can change the text."
          : "Only a school administrator can change the text.",
    };
  }

  const composed = composeEditedNotice(value, await getContactPhone(access.school.id, senderId));

  return composed.ok ? { ok: true, body: composed.body } : composed;
}
