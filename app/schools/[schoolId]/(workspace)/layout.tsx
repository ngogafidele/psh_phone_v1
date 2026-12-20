import { SchoolSidebar } from "@/components/layout/school-sidebar";
import { requireSchoolAccess } from "@/lib/authz";
import {
  RESIDENCY_LABELS,
  schoolClassificationLabel,
} from "@/lib/format";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getFeatureNav } from "@/lib/navigation";

const ROLE_LABELS: Record<string, string> = {
  [SchoolRole.SCHOOL_ADMIN]: "School Administrator",
  [SchoolRole.STAFF]: "Staff",
  SYSTEM_MONITOR: "System Monitor",
};

/**
 * Feature workspace: the persistent left rail plus the content area.
 *
 * This group exists so the dashboard can render full width — there the feature
 * cards are the navigation, and a rail beside them would only repeat it.
 */
export default async function WorkspaceLayout({
  children,
  params,
}: LayoutProps<"/schools/[schoolId]">) {
  const { schoolId } = await params;
  const access = await requireSchoolAccess(schoolId);
  const { school, user, role } = access;
  const nav = await getFeatureNav(access);

  return (
    <div className="mx-auto flex w-full max-w-[96rem] flex-1">
      <SchoolSidebar
        schoolId={school.id}
        schoolName={school.name}
        schoolLogoPublicId={school.logoPublicId}
        schoolMeta={`${schoolClassificationLabel(school)} · ${RESIDENCY_LABELS[school.residency]}`}
        userName={user.name}
        roleLabel={ROLE_LABELS[role] ?? role}
        nav={nav}
      />

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
