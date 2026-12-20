import "server-only";

import { prisma } from "@/lib/db";

/**
 * What a System Monitor has deleted in one school, newest first, for the
 * Deleted page. The only reads that look at deleted rows on purpose.
 */
export async function listDeleted(schoolId: string) {
  const deletedBy = { select: { name: true } } as const;

  const [students, staff, records] = await Promise.all([
    prisma.student.findMany({
      where: { schoolId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        name: true,
        studentNumber: true,
        deletedAt: true,
        deletedBy,
      },
    }),
    prisma.staffMember.findMany({
      where: { schoolId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        name: true,
        staffNumber: true,
        userId: true,
        deletedAt: true,
        deletedBy,
      },
    }),
    prisma.disciplineRecord.findMany({
      where: { schoolId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      select: {
        id: true,
        occurredAt: true,
        pointsDeducted: true,
        deletedAt: true,
        deletedBy,
        violation: { select: { name: true } },
        term: { select: { name: true, academicYear: { select: { name: true } } } },
        // A record of a deleted student only counts again once they are restored.
        student: { select: { name: true, studentNumber: true, deletedAt: true } },
      },
    }),
  ]);

  return { students, staff, records };
}
