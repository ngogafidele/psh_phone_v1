import * as Sentry from "@sentry/nextjs";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { cache } from "react";

import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isSwitchableFeature, type FeatureKey } from "@/lib/features";
import { signInNameOf } from "@/lib/account-names";
import { currentMobileCaller } from "@/lib/mobile/context";
import type { School, SchoolMembership } from "@/lib/generated/prisma/client";
import { SchoolRole, SystemRole } from "@/lib/generated/prisma/enums";

/**
 * Authorization.
 *
 * Every protected operation runs the same sequence:
 *
 *   authenticate  ->  determine authorized schools  ->  verify access to the
 *   requested school  ->  only then query or mutate
 *
 * `requireSchoolAccess` is the single chokepoint for that. Pages, Server
 * Actions and Route Handlers must call it and use the `school` it returns,
 * rather than trusting the `schoolId` they were handed. A `schoolId` from a URL
 * segment, a hidden form field or any client state is an untrusted *request*,
 * never a grant.
 */

export type AuthUser = {
  id: string;
  name: string;
  email: string | null;
  username: string | null;
  /** The username, or the email of an account made before usernames. */
  signInName: string;
  systemRole: SystemRole;
  /** True while the account is still on the temporary password it was issued. */
  mustChangePassword: boolean;
};

/**
 * The one page a user with an unchanged temporary password may still reach.
 * Kept here so the gate and the exemption can never drift apart.
 */
export const CHANGE_PASSWORD_PATH = "/change-password";

/**
 * Deduped for the lifetime of one request, so a page and the components it
 * renders can each ask for the user without repeating the work.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  // A request from the phone app carries a verified phone session instead of
  // NextAuth's cookie (lib/mobile/context.ts). Everything after this point is
  // the same for both: the row is re-read and must still be active.
  const mobile = currentMobileCaller();
  const userId = mobile ? mobile.userId : (await getServerSession(authOptions))?.user?.id;

  if (!userId) {
    return null;
  }

  // The token proves who signed in; it does not prove they are still active.
  // Re-read the row so a deactivated account loses access immediately rather
  // than when their JWT happens to expire.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      username: true,
      systemRole: true,
      isActive: true,
      mustChangePassword: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  // An error report says who it affected by id and role only, never by name,
  // email or phone (lib/sentry-scrub.ts keeps it that way).
  Sentry.setUser({ id: user.id });
  Sentry.setTag("role", user.systemRole);

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    username: user.username,
    // Someone signed in always has one or the other: they signed in with it.
    signInName: signInNameOf(user) ?? "",
    systemRole: user.systemRole,
    mustChangePassword: user.mustChangePassword,
  };
});

/**
 * Signed-in user, or a redirect to the login page.
 *
 * An account still on its issued temporary password is sent to change it
 * first. Every protected page funnels through here — via `requireSchoolAccess`
 * or `requireSystemMonitor` — so the gate covers the whole app from one place.
 * The change-password page itself uses `requireUserForPasswordChange`, which
 * skips this, or the redirect would loop.
 */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (user.mustChangePassword) {
    redirect(CHANGE_PASSWORD_PATH);
  }

  return user;
}

/** For the change-password page: authenticated, but not gated on the flag. */
export async function requireUserForPasswordChange(): Promise<AuthUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

export function isSystemMonitor(user: AuthUser) {
  return user.systemRole === SystemRole.SYSTEM_MONITOR;
}

/** System-level pages. Anyone else is shown a 404 rather than a locked door. */
export async function requireSystemMonitor(): Promise<AuthUser> {
  const user = await requireUser();

  if (!isSystemMonitor(user)) {
    notFound();
  }

  return user;
}

/**
 * Every school the user may reach.
 *
 * A System Monitor oversees the whole estate, so they see all schools. Everyone
 * else sees exactly their active memberships. Both answers come from here, so
 * narrowing the monitor to a subset later is a change in one function.
 */
export const getAccessibleSchools = cache(
  async (user: AuthUser): Promise<School[]> => {
    if (isSystemMonitor(user)) {
      return prisma.school.findMany({ orderBy: { name: "asc" } });
    }

    const memberships = await prisma.schoolMembership.findMany({
      where: { userId: user.id, isActive: true },
      select: { school: true },
      orderBy: { school: { name: "asc" } },
    });

    return memberships.map((membership) => membership.school);
  },
);

/**
 * A System Monitor may look at a school as its administrators or its staff see
 * it (asked for 2026-11-02). The choice lives in this cookie and changes only
 * what the pages show: `requireSchoolAccess` hands the pages that role, while
 * `getSchoolAccess` (Server Actions and Route Handlers) and the page gates keep
 * the monitor's own. It is read only for a monitor, so for anyone else it is
 * inert, and it can only narrow what a monitor sees, never widen it.
 */
export const VIEW_AS_COOKIE = "view-as";

/** The role a System Monitor chose to view schools as, or null for their own view. */
export const getViewAs = cache(async (): Promise<SchoolRole | null> => {
  const value = (await cookies()).get(VIEW_AS_COOKIE)?.value;

  return value === SchoolRole.SCHOOL_ADMIN || value === SchoolRole.STAFF ? value : null;
});

export type SchoolAccess = {
  user: AuthUser;
  school: School;
  /** Null for a System Monitor, who holds no per-school membership. */
  membership: SchoolMembership | null;
  /**
   * The role the user acts as. On pages, a System Monitor viewing the school as
   * an administrator or staff (`getViewAs`) gets that role, so the page renders
   * what they would see; gates that must keep the monitor in use `isMonitor`.
   */
  role: SchoolRole | "SYSTEM_MONITOR";
  /** The signed-in user is a System Monitor, whatever view they chose. */
  isMonitor: boolean;
};

/**
 * Verifies the signed-in user may act inside `schoolId`, and returns the school
 * as loaded by the server.
 *
 * Unauthorized access produces a 404, not a 403: telling an outsider that a
 * school exists but is off-limits is itself a disclosure. From the caller's
 * side, another school's ID is simply not found.
 *
 * Request-cached like getCurrentUser: the school layout, the workspace layout
 * and the page each ask, and the answer cannot change within one render, so
 * the database is asked once. The checks themselves are unchanged.
 */
export const requireSchoolAccess = cache(async function requireSchoolAccess(
  schoolId: string,
): Promise<SchoolAccess> {
  const user = await requireUser();

  const school = await prisma.school.findUnique({ where: { id: schoolId } });

  if (!school) {
    notFound();
  }

  if (isSystemMonitor(user)) {
    return {
      user,
      school,
      membership: null,
      role: (await getViewAs()) ?? "SYSTEM_MONITOR",
      isMonitor: true,
    };
  }

  const membership = await prisma.schoolMembership.findUnique({
    where: {
      userId_schoolId: { userId: user.id, schoolId: school.id },
    },
  });

  if (!membership || !membership.isActive) {
    notFound();
  }

  return { user, school, membership, role: membership.role, isMonitor: false };
});

/**
 * As `requireSchoolAccess`, but also insists the user administers the school.
 * Use for configuration changes; plain staff can still record day-to-day data.
 */
export async function requireSchoolAdmin(
  schoolId: string,
): Promise<SchoolAccess> {
  const access = await requireSchoolAccess(schoolId);

  // A monitor viewing as staff still reaches the page: the view is not a gate.
  if (access.role === SchoolRole.STAFF && !access.isMonitor) {
    notFound();
  }

  return access;
}

/**
 * Non-redirecting variant for Server Actions, which should return an error to
 * the form rather than throw a navigation. Callers must handle `null`.
 */
export async function getSchoolAccess(
  schoolId: string,
): Promise<SchoolAccess | null> {
  const user = await getCurrentUser();

  // Refused while a temporary password is outstanding: the pages are already
  // gated, and an action is reachable without visiting one.
  if (!user || user.mustChangePassword) {
    return null;
  }

  const school = await prisma.school.findUnique({ where: { id: schoolId } });

  if (!school) {
    return null;
  }

  // Always the monitor's own role here: what a monitor may do never follows
  // the view they chose.
  if (isSystemMonitor(user)) {
    return { user, school, membership: null, role: "SYSTEM_MONITOR", isMonitor: true };
  }

  const membership = await prisma.schoolMembership.findUnique({
    where: { userId_schoolId: { userId: user.id, schoolId: school.id } },
  });

  if (!membership || !membership.isActive) {
    return null;
  }

  return { user, school, membership, role: membership.role, isMonitor: false };
}

/**
 * Features a System Monitor has switched off for this school. Request-cached,
 * so the layouts, the page and its navigation share one read.
 */
export const getSwitchedOffFeatures = cache(
  async (schoolId: string): Promise<FeatureKey[]> => {
    const settings = await prisma.schoolFeatureSetting.findMany({
      where: { schoolId, enabled: false },
      select: { feature: true },
    });

    // A key no longer in lib/features.ts, or one made always-on since, is
    // ignored rather than trusted.
    return settings.map((setting) => setting.feature).filter(isSwitchableFeature);
  },
);

/**
 * Whether this user may use a feature in the school they were authorized for.
 *
 * A System Monitor always may: switching a feature off narrows what a school's
 * own users get, never what the monitor can see or do there. On a page where
 * the monitor views the school as its administrators or staff, the answer is
 * theirs, so the page shows what they would see; `requireFeature` still lets
 * the monitor in.
 */
export async function canUseFeature(
  access: SchoolAccess,
  feature: FeatureKey,
): Promise<boolean> {
  if (access.role === "SYSTEM_MONITOR") {
    return true;
  }

  const switchedOff = await getSwitchedOffFeatures(access.school.id);

  return !switchedOff.includes(feature);
}

/**
 * Pages and Route Handlers: a feature switched off for the school is a 404 to
 * its users, the same answer as any page they may not reach.
 */
export async function requireFeature(
  access: SchoolAccess,
  feature: FeatureKey,
): Promise<SchoolAccess> {
  if (!access.isMonitor && !(await canUseFeature(access, feature))) {
    notFound();
  }

  return access;
}

/**
 * Server Actions: `getSchoolAccess`, refused (null) when the feature is
 * switched off for the school and the caller is not a System Monitor.
 */
export async function getFeatureAccess(
  schoolId: string,
  feature: FeatureKey,
): Promise<SchoolAccess | null> {
  const access = await getSchoolAccess(schoolId);

  return access && (await canUseFeature(access, feature)) ? access : null;
}

/**
 * Where a user lands after signing in.
 *
 * Monitors get the system view. School users go straight into a school and are
 * never offered a list: there is no cross-school page for them at all, so a
 * member of several schools lands in the first of them.
 *
 * Returns null when a school user belongs to no school — there is nowhere to
 * send them, and the caller says so rather than redirecting into a loop.
 */
export async function defaultLandingPath(
  user: AuthUser,
): Promise<string | null> {
  if (user.mustChangePassword) {
    return CHANGE_PASSWORD_PATH;
  }

  if (isSystemMonitor(user)) {
    return "/system";
  }

  const schools = await getAccessibleSchools(user);

  return schools.length > 0 ? `/schools/${schools[0]!.id}` : null;
}

/**
 * Non-redirecting System Monitor check, for Server Actions that should return a
 * form error rather than throw a navigation. Mirrors `getSchoolAccess`.
 */
export async function getSystemMonitor(): Promise<AuthUser | null> {
  const user = await getCurrentUser();

  if (!user || user.mustChangePassword || !isSystemMonitor(user)) {
    return null;
  }

  return user;
}
