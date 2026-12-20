// Relative imports only: the unit tests load this under plain node.
import type ExcelJS from "exceljs";

import {
  parseScore,
  sheetShares,
  TVET_KIND_LABEL,
  TVET_KINDS,
  tvetKindsFor,
  type AssessmentKindName,
  type ModuleKindName,
  type SchemeName,
  type SheetWeights,
} from "../marks.ts";
import { addTableSheet, createWorkbook } from "./workbook.ts";
import { isBlank, normaliseHeader, sheetRows, type PlainCell, type SheetRow } from "./read.ts";

/**
 * A subject's (or module's) marks for a class and term, from an Excel file
 * (2026-12-10).
 *
 * One file is one mark sheet. Its header row holds a Student ID column and a
 * column per assessment, headed "Title /max" as the template and the sheet's
 * own download head them. A column whose title is an assessment already on
 * the sheet fills it; any other "Title /max" column is a new assessment,
 * its kind read from how the title starts (CAT, Exam, Formative, Integrated,
 * Comprehensive). Students are matched by Student ID only: the name column is
 * for the person filling the file in.
 *
 * An empty cell changes nothing (the user's choice, 2026-12-10): a mark is
 * deleted on the grid, never by a file.
 *
 * Pure: it knows the sheet only through what the caller passes, and it says
 * what the file would do. Writing is the caller's, after authorization.
 */

/** Per file: a class's roster fits many times over. */
export const MAX_MARK_ROWS = 1000;
/** New assessments one file may add. */
export const MAX_NEW_ASSESSMENTS = 20;
/** The schema's limits on a test (lib/schemas/marks.ts). */
const MAX_TITLE = 40;
const MAX_SCORE = 1000;

const HEADER_SEARCH_ROWS = 15;
const STUDENT_ID_HEADERS = new Set(["studentid", "studentnumber", "learnerid", "learnercode", "learnernumber"]);
const NAME_HEADERS = new Set(["name", "studentname", "learnername", "names"]);
const NUMBER_HEADERS = new Set(["", "no", "number", "n"]);

export type ImportTest = { id: string; kind: AssessmentKindName; title: string; maxScore: number };
export type ImportStudent = { id: string; name: string; studentNumber: string };

export type MarksImportContext = {
  /** The sheet's scheme, or the one a new sheet would take. */
  scheme: SchemeName;
  /** A TVET module's kind: integrated assessment is for specific modules only. */
  moduleKind: ModuleKindName | null;
  /** The sheet's weights, to recognise its download's worked-out columns. */
  weights: SheetWeights;
  tests: ImportTest[];
  roster: ImportStudent[];
};

export type NewAssessment = { title: string; kind: AssessmentKindName; maxScore: number };

export type MarkCell = {
  rowNumber: number;
  studentId: string;
  /** An existing test's id, or `new:<index>` into `newAssessments`. */
  target: string;
  score: number;
};

export type ImportIssue = { row: number; messages: string[] };

export type ParsedMarks =
  | {
      ok: true;
      sheetName: string;
      /** Existing assessments the file has a column for, in file order. */
      filled: ImportTest[];
      newAssessments: NewAssessment[];
      cells: MarkCell[];
      /** Rows naming a student, with or without marks. */
      students: number;
      /** File-wide problems (a column) and row problems; any one stops the upload. */
      issues: ImportIssue[];
      ignoredHeaders: string[];
    }
  | { ok: false; error: string };

/**
 * The columns the sheet's download adds after the tests, worked out from
 * them. Kept in step with `markSheetTable` (lib/excel/studies.ts): they are
 * skipped when the download comes back as an upload.
 */
export function workedOutHeaders(weights: SheetWeights) {
  if (weights.scheme === "TVET") {
    return [...TVET_KINDS.map((kind) => `${TVET_KIND_LABEL[kind]} /${weights.maxMarks}`), `Mark /${weights.maxMarks}`];
  }
  const shares = sheetShares(weights);
  return [`CAT /${shares.cat}`, `Exam /${shares.exam}`, `Total /${weights.maxMarks}`];
}

/** The header of a test's column: "CAT 1 /20". */
export function testHeader(test: { title: string; maxScore: number }) {
  return `${test.title} /${test.maxScore}`;
}

/** "CAT 1 /20" → title and maximum; a header with no "/n" has no maximum. */
export function splitHeader(text: string): { title: string; maxScore: number | null } | { error: string } {
  const cleaned = text.replace(/\s+/g, " ").trim();
  const match = /^(.*?)\s*\/\s*(\S+)$/.exec(cleaned);
  if (!match) return { title: cleaned, maxScore: null };
  const [, title, max] = match;
  if (!/^\d+$/.test(max)) return { error: `"${cleaned}": what it is out of must be a whole number, as in "CAT 1 /20".` };
  return { title: title.trim(), maxScore: Number(max) };
}

/** The kind a new assessment's title names, or null. */
export function kindFromTitle(title: string): AssessmentKindName | null {
  const text = title.trim().toLowerCase();
  if (/^cat\b/.test(text)) return "CAT";
  if (/^exam\b/.test(text) || /^examination\b/.test(text)) return "EXAM";
  if (/^formative\b/.test(text)) return "FORMATIVE";
  if (/^integrated\b/.test(text)) return "INTEGRATED";
  if (/^comprehensive\b/.test(text)) return "COMPREHENSIVE";
  return null;
}

/** The kinds of assessment a sheet takes: CAT and exam, or a TVET module's kinds. */
export function kindsFor(scheme: SchemeName, moduleKind: ModuleKindName | null): AssessmentKindName[] {
  return scheme === "TVET" ? tvetKindsFor(moduleKind) : ["CAT", "EXAM"];
}

function sameTitle(a: string, b: string) {
  return a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();
}

function headerText(cell: PlainCell) {
  if (typeof cell === "string") return cell.replace(/\s+/g, " ").trim();
  if (typeof cell === "number") return String(cell);
  return "";
}

/** A Student ID as a cell holds it: an ID typed as a number loses nothing that matters. */
function idText(cell: PlainCell) {
  if (typeof cell === "string") return cell.trim();
  if (typeof cell === "number") return String(cell);
  return "";
}

/** A score cell as the grid would read its text; a date or a tick box is not a mark. */
function scoreText(cell: PlainCell): string | null {
  if (typeof cell === "number") return Number.isFinite(cell) ? String(cell) : null;
  if (typeof cell === "string") return cell.trim();
  return null;
}

type Column =
  | { index: number; header: string; target: string; maxScore: number }
  | { index: number; header: string; problem: string };

function findHeaderRow(rows: SheetRow[]) {
  for (const row of rows.slice(0, HEADER_SEARCH_ROWS)) {
    const at = row.cells.findIndex((cell) => STUDENT_ID_HEADERS.has(normaliseHeader(cell)));
    if (at !== -1) return { row, idColumn: at };
  }
  return null;
}

export function parseMarksWorkbook(workbook: ExcelJS.Workbook, context: MarksImportContext): ParsedMarks {
  for (const worksheet of workbook.worksheets) {
    const rows = sheetRows(worksheet);
    const found = findHeaderRow(rows);
    if (found) return parseSheet(worksheet.name, rows, found.row, found.idColumn, context);
  }
  return { ok: false, error: 'No sheet in that file has a "Student ID" column. Download the template and fill it in.' };
}

function parseSheet(
  sheetName: string,
  rows: SheetRow[],
  header: SheetRow,
  idColumn: number,
  context: MarksImportContext,
): ParsedMarks {
  const allowed = kindsFor(context.scheme, context.moduleKind);
  const workedOut = workedOutHeaders(context.weights).map((text) => normaliseHeader(text));
  // The download's last worked-out column (Total, or a TVET module's Mark)
  // marks a file as the download, whose worked-out columns are skipped.
  const isDownload = header.cells.some((cell) => normaliseHeader(cell) === workedOut[workedOut.length - 1]);

  const columns: Column[] = [];
  const ignoredHeaders: string[] = [];
  const filled: ImportTest[] = [];
  const newAssessments: NewAssessment[] = [];
  const claimed = new Set<string>();
  const hasExam = context.tests.some((test) => test.kind === "EXAM");

  header.cells.forEach((cell, index) => {
    if (index === idColumn) return;
    const text = headerText(cell);
    const key = normaliseHeader(cell);
    if (NAME_HEADERS.has(key) || (NUMBER_HEADERS.has(key) && text.length <= 3)) {
      if (text) ignoredHeaders.push(text);
      return;
    }
    if (!text) return;

    const split = splitHeader(text);
    if ("error" in split) {
      columns.push({ index, header: text, problem: split.error });
      return;
    }

    const existing = context.tests.find((test) => sameTitle(test.title, split.title));
    if (existing) {
      // The first column for a test wins; a repeat is skipped, as the
      // download repeats "Exam /50" when the exam is out of its own share.
      if (claimed.has(existing.id)) {
        ignoredHeaders.push(text);
        return;
      }
      if (split.maxScore !== null && split.maxScore !== existing.maxScore) {
        columns.push({
          index,
          header: text,
          problem: `"${existing.title}" is out of ${existing.maxScore} on the sheet, but this column says ${split.maxScore}. Download the template again.`,
        });
        claimed.add(existing.id);
        return;
      }
      claimed.add(existing.id);
      filled.push(existing);
      columns.push({ index, header: text, target: existing.id, maxScore: existing.maxScore });
      return;
    }

    if (isDownload && workedOut.includes(key)) {
      ignoredHeaders.push(text);
      return;
    }

    const kind = kindFromTitle(split.title);
    const problem = newAssessmentProblem(split, kind, allowed, context, newAssessments, hasExam);
    if (problem) {
      columns.push({ index, header: text, problem });
      return;
    }

    newAssessments.push({ title: split.title, kind: kind!, maxScore: split.maxScore! });
    columns.push({ index, header: text, target: `new:${newAssessments.length - 1}`, maxScore: split.maxScore! });
  });

  if (columns.length === 0) {
    return {
      ok: false,
      error: `The "${sheetName}" sheet has no assessment columns. Add a column per assessment, headed like "CAT 1 /20".`,
    };
  }

  const body = rows.filter((row) => row.rowNumber > header.rowNumber);
  if (body.length > MAX_MARK_ROWS) {
    return { ok: false, error: `The file has ${body.length} rows. Upload at most ${MAX_MARK_ROWS} at a time.` };
  }

  const issues: ImportIssue[] = [];
  const columnIssues = columns.filter((column) => "problem" in column).map((column) => ("problem" in column ? column.problem : ""));
  if (columnIssues.length > 0) issues.push({ row: header.rowNumber, messages: columnIssues });

  if (newAssessments.length > MAX_NEW_ASSESSMENTS) {
    issues.push({ row: header.rowNumber, messages: [`At most ${MAX_NEW_ASSESSMENTS} new assessments per file.`] });
  }

  const byNumber = new Map(context.roster.map((student) => [student.studentNumber.trim().toLowerCase(), student]));
  const seen = new Map<string, number>();
  const cells: MarkCell[] = [];
  const marked = new Set<string>();
  let students = 0;

  for (const row of body) {
    const messages: string[] = [];
    const id = idText(row.cells[idColumn] ?? null);
    const markCells = columns.filter((column) => !isBlank(row.cells[column.index] ?? null));

    if (!id) {
      // A footnote or a total under the table: no ID and no marks is not a student.
      if (markCells.length > 0) issues.push({ row: row.rowNumber, messages: ["Marks with no Student ID."] });
      continue;
    }

    const student = byNumber.get(id.toLowerCase());
    if (!student) {
      issues.push({ row: row.rowNumber, messages: [`Student ID ${id} is not on this class's list for the term.`] });
      continue;
    }

    const earlier = seen.get(student.id);
    if (earlier !== undefined) {
      issues.push({ row: row.rowNumber, messages: [`${student.name} (${id}) is also on row ${earlier}.`] });
      continue;
    }
    seen.set(student.id, row.rowNumber);
    students += 1;

    for (const column of markCells) {
      if ("problem" in column) continue;
      const text = scoreText(row.cells[column.index] ?? null);
      const result = text === null ? null : parseScore(text, column.maxScore);
      if (result === null || !result.ok) {
        const why = result === null ? "not a mark" : result.error === "A whole number" ? "must be a whole number" : `must be at most ${column.maxScore}`;
        messages.push(`${column.header}: ${shown(row.cells[column.index] ?? null)} ${why}.`);
        continue;
      }
      if (result.score === null) continue;
      cells.push({ rowNumber: row.rowNumber, studentId: student.id, target: column.target, score: result.score });
      marked.add(column.target);
    }

    if (messages.length > 0) issues.push({ row: row.rowNumber, messages });
  }

  // A new column with no marks in it is not an assessment the file gives: it
  // is left out rather than created empty. Its index moves the others.
  const kept = newAssessments.map((_, index) => marked.has(`new:${index}`));
  const renumber = new Map<string, string>();
  let next = 0;
  kept.forEach((keep, index) => {
    if (keep) renumber.set(`new:${index}`, `new:${next++}`);
  });
  const emptyNew = newAssessments.filter((_, index) => !kept[index]);
  for (const assessment of emptyNew) ignoredHeaders.push(`${testHeader(assessment)} (no marks)`);

  return {
    ok: true,
    sheetName,
    filled,
    newAssessments: newAssessments.filter((_, index) => kept[index]),
    cells: cells.map((cell) => (cell.target.startsWith("new:") ? { ...cell, target: renumber.get(cell.target)! } : cell)),
    students,
    issues,
    ignoredHeaders,
  };
}

/** "A or B", "A, B or C". */
function orList(items: string[]) {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

function shown(cell: PlainCell) {
  if (cell instanceof Date) return "a date";
  if (typeof cell === "boolean") return String(cell).toUpperCase();
  return `"${String(cell).trim()}"`;
}

function newAssessmentProblem(
  split: { title: string; maxScore: number | null },
  kind: AssessmentKindName | null,
  allowed: AssessmentKindName[],
  context: MarksImportContext,
  added: NewAssessment[],
  hasExam: boolean,
): string | null {
  const label = `"${split.title}"`;
  const names =
    context.scheme === "TVET"
      ? orList(allowed.map((each) => TVET_KIND_LABEL[each as keyof typeof TVET_KIND_LABEL]))
      : "CAT or Exam";

  if (!split.title) return "A column has a maximum but no name.";
  if (kind === null) {
    return `${label} is not an assessment on this sheet. A new one must start with ${names}, as in "${context.scheme === "TVET" ? "Formative assessment 2" : "CAT 3"} /20".`;
  }
  if (!allowed.includes(kind)) {
    if (kind === "INTEGRATED" && context.scheme === "TVET") return `${label}: integrated assessments are for specific modules only.`;
    return context.scheme === "TVET"
      ? `${label}: this sheet takes ${names}, not CATs or an exam.`
      : `${label}: this sheet takes CATs and an exam.`;
  }
  if (split.maxScore === null) return `${label} is new: say what it is out of, as in "${split.title} /20".`;
  if (split.maxScore < 1 || split.maxScore > MAX_SCORE) return `${label} must be out of 1 to ${MAX_SCORE}.`;
  if (split.title.length > MAX_TITLE) return `${label}: keep the name under ${MAX_TITLE} characters.`;
  if (added.some((other) => sameTitle(other.title, split.title))) return `${label} has two columns.`;
  if (kind === "EXAM" && (hasExam || added.some((other) => other.kind === "EXAM"))) {
    return `${label}: this sheet can have one exam${hasExam ? ", and already has it" : ""}.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

export type TemplateInput = {
  schoolName: string;
  subjectName: string;
  className: string;
  termName: string;
  academicYearName: string;
  scheme: SchemeName;
  moduleKind: ModuleKindName | null;
  tests: ImportTest[];
  roster: ImportStudent[];
  /** "assessmentId:studentId" -> score: the template carries the marks given so far. */
  scores: Record<string, number>;
  /**
   * One assessment's template (2026-12-10, the user's choice): `tests` holds
   * just it, and the file is about it alone. `isNew` when it is not on the
   * sheet yet, so uploading the file adds it.
   */
  single?: { isNew: boolean };
};

/**
 * The sheet's roster and a column per assessment, holding the marks given so
 * far, with how to add an assessment on a second sheet. With `single`, the
 * roster and one assessment's column only.
 */
export function buildMarksTemplate(input: TemplateInput) {
  const workbook = createWorkbook(input.schoolName);
  const allowed = kindsFor(input.scheme, input.moduleKind);
  const example =
    input.scheme === "TVET" ? "Formative assessment 2 /30" : input.tests.some((test) => test.kind === "EXAM") ? "CAT 3 /20" : "Exam /60";
  const only = input.single && input.tests.length === 1 ? input.tests[0] : null;

  addTableSheet(workbook, {
    name: "Marks",
    title: only ? `${input.subjectName} · ${input.className} · ${only.title}` : `${input.subjectName} · ${input.className}`,
    meta: [
      `${input.termName}, ${input.academicYearName}. Fill in the marks and upload this file on the mark sheet's page.`,
      "An empty cell leaves the mark as it is.",
    ],
    columns: [
      { header: "#", width: 5, value: (_s: ImportStudent, i: number) => i + 1, format: "integer" as const },
      { header: "Student ID", width: 16, value: (s: ImportStudent) => s.studentNumber, format: "text" as const },
      { header: "Name", width: 28, value: (s: ImportStudent) => s.name },
      ...input.tests.map((test) => ({
        header: testHeader(test),
        width: Math.max(12, testHeader(test).length + 2),
        value: (s: ImportStudent) => input.scores[`${test.id}:${s.id}`] ?? null,
        format: "integer" as const,
      })),
    ],
    rows: input.roster,
  });

  const kinds =
    input.scheme === "TVET"
      ? allowed.map((kind) => TVET_KIND_LABEL[kind as keyof typeof TVET_KIND_LABEL])
      : ["CAT", "Exam"];
  const help = workbook.addWorksheet("Instructions");
  help.columns = [{ width: 110 }];
  help.addRow(["Uploading marks from this file"]).font = { bold: true, size: 14 };
  const lines = only
    ? [
        `${input.subjectName}, ${input.className}, ${input.termName}: ${testHeader(only)} only.`,
        input.single?.isNew
          ? `${only.title} is not on the mark sheet yet: uploading this file with marks in it adds it, out of ${only.maxScore}.`
          : null,
        "Students are matched by Student ID. Do not change the IDs; the names are only there to help you.",
        `Marks are whole numbers from 0 to ${only.maxScore}.`,
        "An empty cell leaves the student's mark as it is. To delete a mark, clear it on the mark sheet's page.",
        "You will see what the file changes before anything is saved, and nothing is saved if any row has a problem.",
      ].filter((line): line is string => line !== null)
    : null;
  for (const line of lines ?? [
    `${input.subjectName}, ${input.className}, ${input.termName}. One file is one mark sheet.`,
    "Students are matched by Student ID. Do not change the IDs; the names are only there to help you.",
    "Marks are whole numbers from 0 to what the assessment is out of (the number after the /).",
    "An empty cell leaves the student's mark as it is. To delete a mark, clear it on the mark sheet's page.",
    `To add an assessment, add a column headed with its name and what it is out of, as in "${example}".`,
    `A new assessment's name must start with ${orList(kinds)}.${input.scheme === "CAT_EXAM" ? " A sheet has one exam." : ""}`,
    "A new column with no marks in it is left out.",
    "You will see what the file changes before anything is saved, and nothing is saved if any row has a problem.",
  ]) {
    help.addRow([line]);
  }

  return workbook;
}
