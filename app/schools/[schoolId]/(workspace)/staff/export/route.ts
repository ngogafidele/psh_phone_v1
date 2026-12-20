import { canUseFeature, getSchoolAccess } from "@/lib/authz";
import { downloadTable, tableDownload } from "@/lib/downloads";
import { staffDirectoryTable } from "@/lib/excel/staff";
import {
  EMPLOYMENT_TYPE_LABELS,
  positionLabelsFor,
  STAFF_STATUS_LABELS,
} from "@/lib/format";
import { wordingFor } from "@/lib/wording";
import {
  EmploymentType,
  StaffPosition,
  StaffStatus,
} from "@/lib/generated/prisma/enums";
import {
  getStaffVisibility,
  listStaffDirectoryForExport,
} from "@/lib/queries/staff";

/**
 * The staff directory as Excel, or as a PDF with `?format=pdf`, with the
 * page's filters — the same query parameters the Staff page reads (note
 * `employment`, not `employmentType`).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Narrows a raw search param to one of the allowed values, or undefined. */
function pick<T extends string>(
  value: string | null,
  allowed: readonly T[],
): T | undefined {
  return value && allowed.includes(value as T) ? (value as T) : undefined;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await context.params;

  const access = await getSchoolAccess(schoolId);

  // The directory is for administrators and the head teacher; other staff see
  // only their own profile.
  if (
    !access ||
    !(await canUseFeature(access, "staff")) ||
    !(await getStaffVisibility(access)).all
  ) {
    return new Response("Not found", { status: 404 });
  }

  const { school } = access;
  const params = new URL(request.url).searchParams;

  const query = {
    search: params.get("q")?.trim() || undefined,
    position: pick(params.get("position"), Object.values(StaffPosition)),
    employmentType: pick(params.get("employment"), Object.values(EmploymentType)),
    status: pick(params.get("status"), Object.values(StaffStatus)),
    sort: pick(params.get("sort"), [
      "name",
      "staffNumber",
      "position",
      "hireDate",
    ] as const),
    direction: pick(params.get("direction"), ["asc", "desc"] as const),
  };

  const directory = await listStaffDirectoryForExport(school.id, query);
  const positionLabels = positionLabelsFor(wordingFor(school));

  const filterSummary =
    [
      query.search ? `“${query.search}”` : null,
      query.position ? positionLabels[query.position] : null,
      query.employmentType ? EMPLOYMENT_TYPE_LABELS[query.employmentType] : null,
      query.status ? STAFF_STATUS_LABELS[query.status] : null,
    ]
      .filter(Boolean)
      .join(", ") || null;

  return tableDownload(request, {
    school,
    title: "Staff Directory",
    filename: ["staff"],
    tables: [
      downloadTable(
        staffDirectoryTable(directory.members, {
          filterSummary,
          total: directory.total,
          truncated: directory.truncated,
          generatedAt: new Date(),
          positionLabels,
        }),
      ),
    ],
  });
}
