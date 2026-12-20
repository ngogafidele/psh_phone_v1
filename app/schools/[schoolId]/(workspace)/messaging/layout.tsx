import { requireFeature, requireSchoolAdmin } from "@/lib/authz";

/**
 * Messaging is for administrators, and a System Monitor can switch it off for
 * a school. Staff, and everyone when it is off, are shown a 404 for every page
 * here, as for any record they may not reach. The monitor is let through.
 *
 * Guarded in a layout because `(index)` has a `loading.tsx`: a check in the page
 * alone would run after a 200 shell had already streamed. The pages re-check,
 * and the export Route Handler — which no layout covers — checks for itself.
 */
export default async function MessagingLayout({
  children,
  params,
}: LayoutProps<"/schools/[schoolId]/messaging">) {
  const { schoolId } = await params;
  await requireFeature(await requireSchoolAdmin(schoolId), "messaging");

  return children;
}
