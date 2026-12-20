// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node.

/**
 * A class's marksheet (2026-12-15): every student's marks in every subject of
 * a term, each subject split into its parts. A General Education subject
 * shows its CAT part, exam part and total, each out of its share of the
 * subject's maximum; a TVET module shows its formative, integrated and
 * comprehensive parts (each scaled to the module's weight) and its mark.
 * Nothing is stored: the parts are the ones `subjectResult` already works out
 * for the Results page, so the two always agree.
 */

import {
  roundMark,
  sheetShares,
  tvetKindsFor,
  TVET_KINDS,
  TVET_KIND_LABEL,
  type AssessmentKindName,
  type SchemeName,
  type SubjectResult,
  type TvetKindName,
} from "./marks.ts";

export type MarksheetPartKey = "CAT" | "EXAM" | TvetKindName | "TOTAL";

export type MarksheetPart = {
  key: MarksheetPartKey;
  /** The column's short heading. */
  label: string;
  /** Its full name, for a tooltip or a screen reader. */
  title: string;
  /** What the part is out of. */
  outOf: number;
};

/** What a subject column needs to know, as `ClassResults.subjects` gives it. */
export type MarksheetSubjectInput = {
  maxMarks: number;
  catPercent: number;
  scheme: SchemeName;
  kind: "COMPLEMENTARY" | "GENERAL" | "SPECIFIC" | null;
  kinds: AssessmentKindName[];
};

const TVET_SHORT: Record<TvetKindName, string> = {
  FORMATIVE: "FA",
  INTEGRATED: "IA",
  COMPREHENSIVE: "CA",
};

/**
 * A subject's columns on the marksheet, in order, the total last.
 *
 * CAT/exam: a part whose share is 0 carries no marks and is left out. TVET:
 * the kinds its sheet has this term; with none yet, the kinds the module
 * takes (`tvetKindsFor`), so the columns are there before the first test.
 */
export function marksheetParts(subject: MarksheetSubjectInput): MarksheetPart[] {
  const total: MarksheetPart = {
    key: "TOTAL",
    label: subject.scheme === "TVET" ? "Mark" : "Total",
    title: subject.scheme === "TVET" ? "Mark" : "Total",
    outOf: subject.maxMarks,
  };

  if (subject.scheme === "TVET") {
    const given = TVET_KINDS.filter((kind) => subject.kinds.includes(kind));
    const kinds = given.length > 0 ? given : tvetKindsFor(subject.kind);

    return [
      ...kinds.map((kind) => ({
        key: kind,
        label: TVET_SHORT[kind],
        title: TVET_KIND_LABEL[kind],
        outOf: subject.maxMarks,
      })),
      total,
    ];
  }

  const shares = sheetShares(subject);
  const parts: MarksheetPart[] = [];

  if (shares.cat > 0) {
    parts.push({ key: "CAT", label: "CAT", title: "CATs", outOf: roundMark(shares.cat) });
  }
  if (shares.exam > 0) {
    parts.push({ key: "EXAM", label: "Exam", title: "Exam", outOf: roundMark(shares.exam) });
  }

  return [...parts, total];
}

/** One student's figure in one part of a subject; null when there is none yet. */
export function marksheetValue(result: SubjectResult | null, key: MarksheetPartKey): number | null {
  if (!result) return null;

  switch (key) {
    case "CAT":
      return result.cat;
    case "EXAM":
      return result.exam;
    case "TOTAL":
      return result.total;
    default:
      return result.tvet?.[key] ?? null;
  }
}

// ---------------------------------------------------------------------------
// The year's marksheet (stage 2, 2026-12-15): each subject's total in every
// term, then the year's figure, as the annual report card works them out. A
// term's columns, not each term's parts, so a year of three terms stays
// readable (decided with the user).

/** The `?term=` value that asks for the year, as the Remarks page uses it. */
export const ANNUAL_MARKSHEET = "annual";

/** A column on the year's marksheet; `outOf` is null where it has no maximum. */
export type YearPart = { key: string; label: string; title: string; outOf: number | null };

/** "Term 1" -> "T1"; any other name is kept as it is. */
export function shortTermName(name: string): string {
  const match = /^Term (\d+)$/.exec(name.trim());
  return match ? `T${match[1]}` : name;
}

/**
 * A subject's columns on the year's marksheet: one per term (keyed
 * `term:<id>`, out of that term's maximum, or null when the subject was not
 * marked then), the year's figure (`YEAR`), then any `extra` (a TVET
 * module's decision).
 */
export function yearParts(
  terms: { id: string; name: string; outOf: number | null }[],
  year: { label: string; title: string; outOf: number },
  extra: YearPart[] = [],
): YearPart[] {
  return [
    ...terms.map((term) => ({
      key: `term:${term.id}`,
      label: shortTermName(term.name),
      title: term.name,
      outOf: term.outOf,
    })),
    { key: "YEAR", ...year },
    ...extra,
  ];
}

// ---------------------------------------------------------------------------
// The marksheet as one model (stage 3, 2026-12-15): what the page, the Excel
// and the PDF all show, built once by `getMarksheet` (lib/queries/marksheet.ts)
// so the three cannot disagree.

/** A figure; text such as a TVET decision; text with a tone; or nothing yet. */
export type MarksheetCell = number | string | { text: string; tone: "muted" | "danger" } | null;

export type MarksheetColumn = {
  key: string;
  label: string;
  title: string;
  outOf: number | null;
  /** The subject's own total or year figure: set in the foreground, its cells bold. */
  emphasis?: boolean;
};

export type MarksheetGroup = {
  /** The subject's id. */
  id: string;
  /** The heading: the subject's code, else its name; a TVET module's name. */
  label: string;
  title: string;
  /** The code, for the Excel's headers, which stay short; null without one. */
  code: string | null;
  /**
   * The heading written vertically (a TVET module's name, 2026-12-17, asked
   * for by the user: "write the module name. But vertically, so that it does
   * not take too much space").
   */
  turned: boolean;
  columns: MarksheetColumn[];
};

export type MarksheetRow = {
  id: string;
  name: string;
  studentNumber: string;
  position: number | null;
  total: number | null;
  percentage: number | null;
  /** By `${group.id}:${column.key}`. */
  cells: Record<string, MarksheetCell>;
};

export type Marksheet = {
  /** One sentence on what the columns are: with marks only, and with every part. */
  notes: { marksOnly: string; detailed: string };
  /** Students on the roster. */
  students: number;
  /** Subjects the class has at all; `groups` are those shown. */
  subjects: number;
  groups: MarksheetGroup[];
  totalOutOf: number;
  rows: MarksheetRow[];
};

/**
 * The columns the marksheet shows unless asked for more (2026-12-15, asked for
 * by the user: "only show marks on subjects"): a subject's own mark, the term's
 * Total (TVET: Mark) or the year's (Year; TVET: Annual), and a TVET module's
 * decision. The parts and each term's marks are behind a switch.
 */
const MARK_COLUMNS = new Set(["TOTAL", "YEAR", "DECISION"]);

/** The marksheet with only each subject's mark: what the page, PDF and Excel show by default. */
export function marksOnly(sheet: Marksheet): Marksheet {
  return {
    ...sheet,
    groups: sheet.groups.map((group) => ({
      ...group,
      columns: group.columns.filter((column) => MARK_COLUMNS.has(column.key)),
    })),
  };
}

/** The `?detail=` value that asks for every part, on the page and its downloads. */
export const DETAIL_ON = "1";

/** A cell's key in `MarksheetRow.cells`. */
export function cellKey(group: { id: string }, column: { key: string }) {
  return `${group.id}:${column.key}`;
}

/** A cell as plain text for a download: a figure as given, nothing as null. */
export function cellText(cell: MarksheetCell): string | number | null {
  if (cell === null || typeof cell === "number" || typeof cell === "string") return cell;
  return cell.text;
}

/** Subjects in order, a new band whenever the next would pass `cap`. */
function fillBands(groupWidths: number[], cap: number): number[][] {
  const bands: number[][] = [];
  let band: number[] = [];
  let used = 0;

  groupWidths.forEach((width, index) => {
    if (band.length > 0 && used + width > cap) {
      bands.push(band);
      band = [];
      used = 0;
    }
    band.push(index);
    used += width;
  });

  if (band.length > 0) bands.push(band);
  return bands;
}

/**
 * How a printed marksheet too wide for its page is cut (stage 3): the
 * subjects, kept whole and in order, shared into as few bands as fit
 * `available` points each (beside the name and totals, which every band
 * repeats), and as even as that allows, so the last page is not a stub.
 * Returns each band's group indexes. A single subject wider than a band gets
 * a band of its own.
 */
export function splitIntoBands(groupWidths: number[], available: number): number[][] {
  const fewest = fillBands(groupWidths, available);
  if (fewest.length <= 1) return fewest;

  const total = groupWidths.reduce((sum, width) => sum + width, 0);
  // The smallest cap that still needs no more bands: from an even share up.
  for (let cap = Math.ceil(total / fewest.length); cap < available; cap += 1) {
    const bands = fillBands(groupWidths, cap);
    if (bands.length <= fewest.length) return bands;
  }
  return fewest;
}
