import { getFeatureAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { json, notFound, withMobileAuth } from "@/lib/mobile/route";

/**
 * The violations that can be recorded in this school: active ones only, each
 * with the points it usually deducts (the most a recorder may take).
 */
export const GET = withMobileAuth<{ schoolId: string }>(async (_request, { params }) => {
  const access = await getFeatureAccess(params.schoolId, "discipline");

  if (!access) {
    return notFound();
  }

  const violations = await prisma.violation.findMany({
    where: { schoolId: access.school.id, isActive: true },
    orderBy: [{ category: "asc" }, { name: "asc" }],
    select: { id: true, name: true, category: true, defaultDeduction: true, description: true },
  });

  return json({ ok: true, violations });
});
