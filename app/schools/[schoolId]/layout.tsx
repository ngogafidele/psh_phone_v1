import { SchoolHeader } from "@/components/layout/school-header";
import { SchoolSidebarTrigger } from "@/components/layout/school-sidebar";
import { MonitorBar, ViewAsBanner } from "@/components/layout/view-as";
import { StudentSearch } from "@/components/students/student-search";
import { SupportChat } from "@/components/support/support-chat";
import { SupportInboxLink } from "@/components/support/support-inbox-link";
import { isSystemMonitor, requireSchoolAccess } from "@/lib/authz";
import {
  RESIDENCY_LABELS,
  schoolClassificationLabel,
} from "@/lib/format";
import { SchoolRole } from "@/lib/generated/prisma/enums";
import { getFeatureNav } from "@/lib/navigation";
import { getAcademicContext } from "@/lib/queries/academic";

const ROLE_LABELS: Record<string, string> = {
  [SchoolRole.SCHOOL_ADMIN]: "School Administrator",
  [SchoolRole.STAFF]: "Staff",
  SYSTEM_MONITOR: "System Monitor",
};

/**
 * Gate and top header for everything under one school.
 *
 * The sidebar is NOT here — it belongs to the (workspace) group, so the
 * dashboard renders full width and the feature pages get the persistent rail.
 * The header is shared by both, which is why the mobile sidebar trigger is
 * passed in from this level.
 *
 * The authorization check lives in the layout rather than the pages: with a
 * `loading.tsx` further down, Next would otherwise stream a 200 shell before a
 * page could redirect or 404, showing an unauthorized visitor a frame of the
 * workspace. That was the Stage 4 `/system` regression.
 */
export default async function SchoolLayout({
  children,
  params,
}: LayoutProps<"/schools/[schoolId]">) {
  const { schoolId } = await params;
  const access = await requireSchoolAccess(schoolId);
  const { school, user, role, isMonitor } = access;
  const [{ academicYear, term }, nav] = await Promise.all([
    getAcademicContext(school.id),
    getFeatureNav(access),
  ]);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <SchoolHeader
        school={school}
        academicYear={academicYear}
        term={term}
        user={user}
        // The account menu says who is signed in, whatever view they chose.
        role={isMonitor ? "SYSTEM_MONITOR" : role}
        // A monitor is passing through and needs a way back to the estate
        // view; a school user has no cross-school page to return to. In their
        // own view the monitor bar below carries the link (SM-25); while
        // viewing as someone else, the header keeps it.
        showBackToSystem={isSystemMonitor(user) && !(isMonitor && role === "SYSTEM_MONITOR")}
        viewAs={isMonitor ? role : undefined}
        // Mounted for the whole school so the dashboard and every Students and
        // Discipline page carry it; the component itself renders nothing on the
        // features that are not about students.
        search={<StudentSearch schoolId={school.id} />}
        // Not a switchable feature: every school user can always ask for help.
        support={isMonitor ? <SupportInboxLink /> : <SupportChat schoolId={school.id} />}
        leading={
          <SchoolSidebarTrigger
            schoolId={school.id}
            schoolName={school.name}
            schoolLogoPublicId={school.logoPublicId}
            schoolMeta={`${schoolClassificationLabel(school)} · ${RESIDENCY_LABELS[school.residency]}`}
            userName={user.name}
            roleLabel={ROLE_LABELS[role] ?? role}
            nav={nav}
          />
        }
      />

      {isMonitor && role !== "SYSTEM_MONITOR" ? <ViewAsBanner view={role} /> : null}
      {isMonitor && role === "SYSTEM_MONITOR" ? <MonitorBar schoolName={school.name} /> : null}

      {children}
    </div>
  );
}
