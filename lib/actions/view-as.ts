"use server";

import { cookies } from "next/headers";

import { getSystemMonitor, VIEW_AS_COOKIE } from "@/lib/authz";
import { SchoolRole } from "@/lib/generated/prisma/enums";

/**
 * Lets a System Monitor see schools as their administrators or staff do, or go
 * back to their own view (null). Only the pages change; see `getViewAs`.
 *
 * Refused for anyone else, though the cookie would be ignored for them anyway.
 * A browser-session cookie, so a closed browser is back to the monitor's view.
 */
export async function setViewAsAction(
  view: SchoolRole | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await getSystemMonitor())) {
    return { ok: false, error: "Only a System Monitor can change the view." };
  }

  const jar = await cookies();

  if (view === SchoolRole.SCHOOL_ADMIN || view === SchoolRole.STAFF) {
    jar.set(VIEW_AS_COOKIE, view, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
  } else {
    jar.delete(VIEW_AS_COOKIE);
  }

  return { ok: true };
}
