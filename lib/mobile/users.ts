import "server-only";

import { getAccessibleSchools, getSwitchedOffFeatures, type AuthUser } from "@/lib/authz";
import { signInNameOf } from "@/lib/account-names";
import { prisma } from "@/lib/db";
import { FEATURES, type FeatureKey } from "@/lib/features";
import { SystemRole } from "@/lib/generated/prisma/enums";

export type MobileSchool = {
  id: string;
  name: string;
  role: "SCHOOL_ADMIN" | "STAFF" | "SYSTEM_MONITOR";
  /** Built features this user may use in this school. */
  features: FeatureKey[];
};

export type MobileUser = {
  user: { id: string; name: string; signInName: string; isSystemMonitor: boolean };
  schools: MobileSchool[];
};

/**
 * The user and their schools, as the phone shows them after sign-in. Uses the
 * same helpers as the website (`getAccessibleSchools`, the per-school feature
 * switches), so the phone offers exactly what the website would.
 */
export async function describeUser(userId: string): Promise<MobileUser> {
  const row = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, email: true, username: true, systemRole: true, mustChangePassword: true },
  });

  const user: AuthUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    signInName: signInNameOf(row) ?? "",
    systemRole: row.systemRole,
    mustChangePassword: row.mustChangePassword,
  };

  const isSystemMonitor = row.systemRole === SystemRole.SYSTEM_MONITOR;
  const schools = await getAccessibleSchools(user);

  const memberships = isSystemMonitor
    ? new Map<string, "SCHOOL_ADMIN" | "STAFF">()
    : new Map(
        (
          await prisma.schoolMembership.findMany({
            where: { userId, isActive: true },
            select: { schoolId: true, role: true },
          })
        ).map((membership) => [membership.schoolId, membership.role]),
      );

  const built = FEATURES.filter((feature) => feature.enabled).map((feature) => feature.key);

  return {
    user: { id: row.id, name: row.name, signInName: user.signInName, isSystemMonitor },
    schools: await Promise.all(
      schools.map(async (school) => {
        const off = isSystemMonitor ? [] : await getSwitchedOffFeatures(school.id);

        return {
          id: school.id,
          name: school.name,
          role: isSystemMonitor ? ("SYSTEM_MONITOR" as const) : (memberships.get(school.id) ?? "STAFF"),
          features: built.filter((key) => !off.includes(key)),
        };
      }),
    ),
  };
}
