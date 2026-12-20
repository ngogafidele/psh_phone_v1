import { requireFeature, requireSchoolAccess } from "@/lib/authz";

/**
 * Timetable can be switched off for a school by a System Monitor; its users
 * then get a 404 for every page here. The monitor is let through.
 *
 * Guarded in a layout so the check runs before any `loading.tsx` streams a
 * shell. Server Actions, which no layout covers, check for themselves.
 */
export default async function TimetableLayout({
  children,
  params,
}: LayoutProps<"/schools/[schoolId]/timetable">) {
  const { schoolId } = await params;
  await requireFeature(await requireSchoolAccess(schoolId), "timetable");

  return children;
}
