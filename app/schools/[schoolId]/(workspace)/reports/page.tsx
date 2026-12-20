import type { Metadata } from "next";

import { ComingSoon } from "@/components/dashboard/coming-soon";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";

export const metadata: Metadata = {
  title: getFeature("reports").name,
};

export default async function ReportsPage(
  props: PageProps<"/schools/[schoolId]/reports">,
) {
  const { schoolId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);

  return (
    <ComingSoon featureKey="reports" schoolId={school.id} schoolName={school.name} />
  );
}
