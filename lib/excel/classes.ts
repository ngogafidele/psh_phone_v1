import type { TableSheet } from "@/lib/excel/workbook";
import { SECTION_LABELS } from "@/lib/format";
import { SchoolCategory } from "@/lib/generated/prisma/enums";
import type { ClassWithCounts } from "@/lib/queries/students";
import { wordingFor, type Wording } from "@/lib/wording";

/**
 * The school's classes this academic year with their enrolment, as the class
 * cards on the Students overview and on Studies show them (2026-10-27).
 */
export function classesTable(
  classes: ClassWithCounts[],
  /** `wording`: the school's words for a class; General Education when omitted. */
  options: { academicYearName: string | null; wording?: Wording },
): TableSheet<ClassWithCounts> {
  const w = options.wording ?? wordingFor({ category: SchoolCategory.GENERAL_EDUCATION });
  const students = classes.reduce((sum, entry) => sum + entry.studentCount, 0);

  return {
    name: w.Classes,
    title: w.Classes,
    meta: [
      `${classes.length} ${classes.length === 1 ? w.class : w.classes}${options.academicYearName ? ` · ${options.academicYearName}` : ""} · ${students} ${students === 1 ? "student" : "students"} enrolled`,
    ],
    columns: [
      { header: w.Class, width: 20, value: (c) => c.name },
      { header: w.Level, width: 12, value: (c) => c.level },
      { header: "Section", width: 11, value: (c) => (c.section ? SECTION_LABELS[c.section] : null) },
      { header: "Students", width: 10, value: (c) => c.studentCount, format: "integer" },
      { header: "Capacity", width: 10, value: (c) => c.capacity, format: "integer" },
      { header: "Boys", width: 8, value: (c) => c.boys, format: "integer" },
      { header: "Girls", width: 8, value: (c) => c.girls, format: "integer" },
    ],
    rows: classes,
    footnote: classes.length === 0 ? `No ${w.classes} this academic year.` : null,
  };
}
