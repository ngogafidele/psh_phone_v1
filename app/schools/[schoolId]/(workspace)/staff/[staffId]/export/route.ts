import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import {
  staffAssignmentsTable,
  staffAttendanceTable,
  staffDetailsTable,
  staffLeaveTable,
} from "@/lib/excel/staff-profile";
import {
  findVisibleStaffProfile,
  getStaffAttendance,
  listStaffAssignments,
  listStaffLeave,
} from "@/lib/queries/staff";
import { positionLabelsFor } from "@/lib/format";
import { wordingFor } from "@/lib/wording";

/**
 * One staff member's profile as Excel, or as a PDF with `?format=pdf`
 * (2026-10-27): details, this year's posts, this term's attendance (every
 * day, not only the latest the page shows) and leave. The same rule as the
 * page: administrators, monitors and the head teacher any profile, other
 * staff only their own; anything else is a 404.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** More school days than any term has. */
const WHOLE_TERM = 400;

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string; staffId: string }> },
) {
  const { schoolId, staffId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  if (!access || !(await canUseFeature(access, "staff"))) {
    return new Response("Not found", { status: 404 });
  }

  const member = await findVisibleStaffProfile(access, staffId);

  if (!member) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;

  const [assignments, attendance, leave] = await Promise.all([
    listStaffAssignments(school.id, member.id),
    getStaffAttendance(school.id, member.id, WHOLE_TERM),
    listStaffLeave(school.id, member.id),
  ]);

  return tableDownload(request, {
    school,
    title: member.name,
    filename: [member.name, member.staffNumber],
    tables: [
      downloadTable(staffDetailsTable(member, positionLabelsFor(wordingFor(school)))),
      downloadTable(staffAssignmentsTable(assignments, wordingFor(school))),
      downloadTable(staffAttendanceTable(attendance)),
      downloadTable(staffLeaveTable(leave)),
    ],
  });
}
