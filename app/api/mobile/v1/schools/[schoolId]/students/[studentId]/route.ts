import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { iso, json, notFound, withMobileAuth } from "@/lib/mobile/route";
import { permissionStatus } from "@/lib/permissions";
import { getAcademicContext } from "@/lib/queries/academic";
import { getStudentDisciplinePoints } from "@/lib/queries/discipline";
import { isSeniorMember } from "@/lib/queries/staff";
import { getStudentProfile } from "@/lib/queries/students";

/** A Cloudinary delivery URL for a profile photo, as the website's images use. */
function photoUrl(publicId: string | null) {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

  return publicId && cloudName
    ? `https://res.cloudinary.com/${cloudName}/image/upload/c_fill,g_face,w_256,h_256,f_auto,q_auto/${publicId}`
    : null;
}

/**
 * One student's card for the phone: who they are, their class, this term's
 * points, whether they are out on a permission, and Parent 1 with the right to
 * call. The same rules as the website's profile page: everyone in the school
 * sees Parent 1's number, only senior members get the Call button.
 */
export const GET = withMobileAuth<{ schoolId: string; studentId: string }>(async (_request, { params }) => {
  const access = await getSchoolAccess(params.schoolId);

  if (!access) {
    return notFound();
  }

  const { school } = access;
  // Scoped to the school the server resolved: another school's student is not found.
  const profile = await getStudentProfile(school.id, params.studentId);

  if (!profile) {
    return notFound();
  }

  const { student, currentEnrollment } = profile;

  const [canCall, disciplineOn, permissionsOn] = await Promise.all([
    isSeniorMember(access),
    canUseFeature(access, "discipline"),
    canUseFeature(access, "permissions"),
  ]);

  const { term } = await getAcademicContext(school.id);
  const points = disciplineOn && term ? await getStudentDisciplinePoints(school.id, student.id, term.id) : null;

  const openPermission = permissionsOn
    ? await prisma.studentPermission.findFirst({
        where: { schoolId: school.id, studentId: student.id, returnedAt: null },
        orderBy: { departsAt: "desc" },
        select: { id: true, destination: true, departsAt: true, returnsBy: true, returnedAt: true },
      })
    : null;

  return json({
    ok: true,
    student: {
      id: student.id,
      studentNumber: student.studentNumber,
      name: student.name,
      status: student.status,
      gender: student.gender,
      className: currentEnrollment?.class.name ?? null,
      photoUrl: photoUrl(student.photoPublicId),
      parent1: {
        name: student.parent1Name,
        phone: student.parent1Phone?.trim() || null,
        canCall,
      },
      parent2: { name: student.parent2Name, phone: student.parent2Phone?.trim() || null },
      points: points && term ? { term: term.name, current: points.current, deducted: points.deducted } : null,
      openPermission: openPermission
        ? {
            id: openPermission.id,
            destination: openPermission.destination,
            departsAt: iso(openPermission.departsAt),
            returnsBy: iso(openPermission.returnsBy),
            status: permissionStatus(openPermission),
          }
        : null,
    },
  });
});
