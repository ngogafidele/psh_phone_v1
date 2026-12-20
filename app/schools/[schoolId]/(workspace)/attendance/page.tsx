import type { Metadata } from "next";

import { ComingSoon } from "@/components/dashboard/coming-soon";
import { requireSchoolAccess } from "@/lib/authz";
import { getFeature } from "@/lib/features";

export const metadata: Metadata = {
  title: getFeature("attendance").name,
};

export default async function AttendancePage(
  props: PageProps<"/schools/[schoolId]/attendance">,
) {
  const { schoolId } = await props.params;
  const { school } = await requireSchoolAccess(schoolId);

  return (
    <ComingSoon featureKey="attendance" schoolId={school.id} schoolName={school.name} />
  );
}
