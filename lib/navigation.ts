// Server-side: decided from the resolved school access.
import { getSwitchedOffFeatures, type SchoolAccess } from "@/lib/authz";
import { FEATURES, type FeatureNav } from "@/lib/features";
import { SchoolRole } from "@/lib/generated/prisma/enums";

/**
 * How the school's features are offered to this user — the dashboard cards and
 * the sidebar both render from this, so the two can never disagree.
 *
 * Hidden from everyone: features not built yet, and features a System Monitor
 * switched off for the school (the monitor manages those from /system, and
 * can still open their pages by URL). Staff also do not see Messaging. Everyone
 * sees the Staff list; which profiles open from it is decided on that page.
 * This is presentation only: every route and action enforces the same rules
 * on its own.
 */
export async function getFeatureNav(access: SchoolAccess): Promise<FeatureNav> {
  const switchedOff = await getSwitchedOffFeatures(access.school.id);

  const hidden = FEATURES.filter(
    (feature) =>
      !feature.enabled ||
      switchedOff.includes(feature.key) ||
      (feature.key === "messaging" && access.role === SchoolRole.STAFF),
  ).map((feature) => feature.key);

  // Settings (2026-11-09) follows the role shown, so a monitor viewing as
  // staff sees staff's sidebar; the page itself still lets the monitor in.
  return { hidden, hrefs: {}, settings: access.role !== SchoolRole.STAFF };
}
