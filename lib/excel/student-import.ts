// Relative imports, and the database client passed in rather than imported:
// `prisma/verify-excel-import.mts` runs this exact code — template, parser and
// bulk write — against the real database under plain node.
import ExcelJS from "exceljs";

import { TRANSACTION_OPTIONS } from "../constants.ts";
import { Prisma, type PrismaClient } from "../generated/prisma/client.ts";
import { Gender, SchoolCategory, StudentStatus } from "../generated/prisma/enums.ts";
import { wordingFor, type Wording } from "../wording.ts";
import {
  formatStudentNumber,
  highestIssuedSequence,
  type StudentNumberStem,
} from "../student-numbers.ts";
import {
  cellDate,
  cellText,
  normaliseHeader,
  sheetRows,
  type PlainCell,
  type SheetRow,
} from "./read.ts";

/**
 * Registering students from a spreadsheet.
 *
 * This module turns a workbook into rows shaped exactly like the registration
 * form's payload, so the Server Action can validate every row with the same
 * `createStudentSchema` the form uses — one set of rules, whichever way a
 * student arrives. It deliberately knows nothing about authorization: callers
 * resolve school access first and pass the school the server returned.
 *
 * What the file can never supply: a school, a student number, or a class.
 * The school comes from the session, numbers are generated here in sequence,
 * and placing a student in a class stays on the class pages, where the history
 * of the placement is kept.
 */

/** Per file. A term's intake fits; a whole-school migration is a few files. */
export const MAX_IMPORT_ROWS = 1000;

export type StudentImportField =
  | "name"
  | "gender"
  | "dateOfBirth"
  | "admissionDate"
  | "status"
  | "phone"
  | "email"
  | "parent1Name"
  | "parent1Phone"
  | "parent2Name"
  | "parent2Phone"
  | "district"
  | "sector"
  | "cell"
  | "village";

type ColumnKind = "text" | "phone" | "date" | "gender" | "status";

type ImportColumn = {
  field: StudentImportField;
  header: string;
  /** Other spellings accepted, already normalised (see `normaliseHeader`). */
  aliases: string[];
  required: boolean;
  kind: ColumnKind;
  width: number;
  note: string;
};

export const STUDENT_IMPORT_COLUMNS: readonly ImportColumn[] = [
  { field: "name", header: "Name", aliases: ["name", "names", "fullname", "studentname", "studentnames"], required: true, kind: "text", width: 30, note: "Required. The whole name, surname first, e.g. Mugisha Jean Paul." },
  { field: "gender", header: "Gender", aliases: ["gender", "sex"], required: false, kind: "gender", width: 10, note: "Optional. Male or Female." },
  { field: "dateOfBirth", header: "Date of birth", aliases: ["dateofbirth", "dob", "birthdate"], required: false, kind: "date", width: 14, note: "Optional. A date cell, or text as DD/MM/YYYY." },
  { field: "admissionDate", header: "Admission date", aliases: ["admissiondate", "admitted", "dateofadmission"], required: false, kind: "date", width: 15, note: "Optional. Left blank, it is the day of the import." },
  { field: "status", header: "Status", aliases: ["status"], required: false, kind: "status", width: 13, note: "Optional. Active, Inactive, Graduated or Transferred. Left blank, Active." },
  { field: "phone", header: "Phone", aliases: ["phone", "phonenumber", "studentphone"], required: false, kind: "phone", width: 15, note: "Optional." },
  { field: "email", header: "Email", aliases: ["email", "emailaddress", "studentemail"], required: false, kind: "text", width: 24, note: "Optional." },
  { field: "parent1Name", header: "Parent 1", aliases: ["parent1", "parent1name"], required: false, kind: "text", width: 22, note: "Optional. The parent or guardian the school contacts." },
  { field: "parent1Phone", header: "Parent 1 phone", aliases: ["parent1phone", "parent1phonenumber"], required: false, kind: "phone", width: 16, note: "Optional. A Rwandan mobile, the number the school texts, e.g. 0788123456. A blank or wrong number still imports, and is flagged on the student's row." },
  { field: "parent2Name", header: "Parent 2", aliases: ["parent2", "parent2name"], required: false, kind: "text", width: 22, note: "Optional." },
  { field: "parent2Phone", header: "Parent 2 phone", aliases: ["parent2phone", "parent2phonenumber"], required: false, kind: "phone", width: 16, note: "Optional. Kept on record; not texted." },
  { field: "district", header: "District", aliases: ["district"], required: false, kind: "text", width: 16, note: "Optional. Where the student lives, e.g. Gasabo." },
  { field: "sector", header: "Sector", aliases: ["sector"], required: false, kind: "text", width: 16, note: "Optional, e.g. Kacyiru." },
  { field: "cell", header: "Cell", aliases: ["cell"], required: false, kind: "text", width: 16, note: "Optional." },
  { field: "village", header: "Village", aliases: ["village", "umudugudu"], required: false, kind: "text", width: 16, note: "Optional." },
];

const GENDER_WORDS: Record<string, Gender> = {
  male: Gender.MALE,
  m: Gender.MALE,
  boy: Gender.MALE,
  female: Gender.FEMALE,
  f: Gender.FEMALE,
  girl: Gender.FEMALE,
};

const STATUS_WORDS: Record<string, StudentStatus> = {
  active: StudentStatus.ACTIVE,
  inactive: StudentStatus.INACTIVE,
  graduated: StudentStatus.GRADUATED,
  transferred: StudentStatus.TRANSFERRED,
};

// ---------------------------------------------------------------------------
// Template
// ---------------------------------------------------------------------------

const TEMPLATE_SHEET = "Students";

/**
 * A blank workbook with the columns in order, dropdowns for Gender and Status,
 * date formatting on the date columns, and text formatting on phone columns so
 * Excel keeps the leading zero. It carries no example row — an example left
 * in place would be imported as a student — so the guidance lives on a second
 * sheet instead.
 */
export function buildStudentImportTemplate(
  schoolName: string,
  wording: Wording = wordingFor({ category: SchoolCategory.GENERAL_EDUCATION }),
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = schoolName;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(TEMPLATE_SHEET);

  sheet.columns = STUDENT_IMPORT_COLUMNS.map((column) => ({
    header: column.required ? `${column.header} *` : column.header,
    key: column.field,
    width: column.width,
    style: {
      numFmt:
        column.kind === "date"
          ? "dd/mm/yyyy"
          : column.field === "phone" || column.field === "parent1Phone"
            ? "@"
            : "General",
    },
  }));

  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const lists: Partial<Record<ColumnKind, string>> = {
    gender: '"Male,Female"',
    status: '"Active,Inactive,Graduated,Transferred"',
  };

  STUDENT_IMPORT_COLUMNS.forEach((column, index) => {
    const list = lists[column.kind];
    if (!list) return;

    for (let row = 2; row <= MAX_IMPORT_ROWS + 1; row++) {
      sheet.getCell(row, index + 1).dataValidation = {
        type: "list",
        allowBlank: !column.required,
        formulae: [list],
        showErrorMessage: true,
        errorTitle: column.header,
        error: `Choose from the list: ${list.replaceAll('"', "")}.`,
      };
    }
  });

  const help = workbook.addWorksheet("Instructions");
  help.columns = [{ width: 24 }, { width: 80 }];

  help.addRow(["Registering students from this file"]).font = { bold: true, size: 14 };
  help.addRow([`${schoolName}. Fill in the "${TEMPLATE_SHEET}" sheet, one student per row, then upload it from Students → List.`]);
  help.addRow(["Student IDs are assigned automatically, in order, when the file is imported. Do not add an ID column."]);
  help.addRow([`Placing students in ${wording.aClass} is done afterwards, from the ${wording.class} page.`]);
  help.addRow([`At most ${MAX_IMPORT_ROWS} students per file. Columns marked * are required.`]);
  help.addRow([]);
  help.addRow(["Column", "What to enter"]).font = { bold: true };

  for (const column of STUDENT_IMPORT_COLUMNS) {
    help.addRow([column.header, column.note]);
  }

  return workbook;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

/** One spreadsheet row, shaped like the registration form's payload. */
export type ParsedStudentRow = {
  rowNumber: number;
  /**
   * Text values keyed by form field, as the form would post them: a blank
   * cell is "", a column the file does not have is absent.
   */
  input: Partial<Record<StudentImportField, string>>;
  /**
   * Cells that could not be read at all (an impossible date, an unknown
   * gender), keyed by field. Schema errors are added on top by the caller.
   */
  problems: Partial<Record<StudentImportField | "row", string>>;
};

export type ParsedStudentSheet =
  | {
      ok: true;
      sheetName: string;
      rows: ParsedStudentRow[];
      /** Header cells that matched no column, so the user can see what was skipped. */
      ignoredHeaders: string[];
    }
  | { ok: false; error: string };

type HeaderMatch = {
  headerRow: number;
  columns: Map<number, ImportColumn>;
  ignored: string[];
};

/** How far down a sheet to look for the header row, past any title lines. */
const HEADER_SEARCH_ROWS = 10;

function matchHeaders(cells: PlainCell[]) {
  const columns = new Map<number, ImportColumn>();
  const ignored: string[] = [];

  cells.forEach((cell, index) => {
    const key = normaliseHeader(cell);
    if (!key) return;

    const column = STUDENT_IMPORT_COLUMNS.find(
      (candidate) =>
        candidate.aliases.includes(key) ||
        normaliseHeader(candidate.header) === key,
    );

    // The first column claiming a field wins; a repeat is ignored, not merged.
    if (column && ![...columns.values()].includes(column)) {
      columns.set(index, column);
    } else if (typeof cell === "string") {
      ignored.push(cell.trim());
    }
  });

  return { columns, ignored };
}

function findHeader(rows: SheetRow[]): HeaderMatch | null {
  for (const row of rows.slice(0, HEADER_SEARCH_ROWS)) {
    const { columns, ignored } = matchHeaders(row.cells);
    const fields = new Set([...columns.values()].map((column) => column.field));

    if (fields.has("name")) {
      return { headerRow: row.rowNumber, columns, ignored };
    }
  }

  return null;
}

function lookup<T>(words: Record<string, T>, text: string) {
  return words[text.toLowerCase().replace(/[^a-z]/g, "")];
}

/** "YYYY-MM-DD" for today in Kigali, matching the form's admission default. */
export function kigaliToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kigali",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function readRow(
  cells: PlainCell[],
  columns: Map<number, ImportColumn>,
  today: string,
): Pick<ParsedStudentRow, "input" | "problems"> {
  const input: ParsedStudentRow["input"] = {};
  const problems: ParsedStudentRow["problems"] = {};

  // A blank cell in a column the file has becomes "", exactly as the form
  // posts an empty field, so the schema answers with its own wording ("Enter a
  // first name.") rather than a type error about a missing value. Status is
  // the exception: blank must stay absent for the schema's Active default.
  for (const [index, column] of columns) {
    const cell = cells[index] ?? null;

    switch (column.kind) {
      case "text": {
        input[column.field] = cellText(cell) ?? "";
        break;
      }

      case "phone": {
        // A number typed into Excel loses its leading zero: 788123456 is
        // 0788123456, and is put back the way the school wrote it.
        const text = cellText(cell) ?? "";
        input[column.field] = /^7\d{8}$/.test(text) ? `0${text}` : text;
        break;
      }

      case "date": {
        const reading = cellDate(cell);

        if (!reading.ok) {
          problems[column.field] =
            `${column.header}: "${cellText(cell)}" is not a date. Use a date cell, or DD/MM/YYYY.`;
        } else {
          input[column.field] = reading.value ?? "";
        }
        break;
      }

      case "gender": {
        const text = cellText(cell);

        if (text === undefined) {
          input.gender = "";
          break;
        }

        const gender = lookup(GENDER_WORDS, text);
        if (gender) input.gender = gender;
        else problems.gender = `Gender: "${text}" is not Male or Female.`;
        break;
      }

      case "status": {
        const text = cellText(cell);
        if (text === undefined) break;

        const status = lookup(STATUS_WORDS, text);
        if (status) input.status = status;
        else
          problems.status = `Status: "${text}" is not Active, Inactive, Graduated or Transferred.`;
        break;
      }
    }
  }

  // The form offers today as the admission date; a blank cell means the same.
  if (!input.admissionDate && !problems.admissionDate) {
    input.admissionDate = today;
  }

  return { input, problems };
}

/**
 * Same person twice: same name and date of birth, ignoring capitals and spacing.
 * Shared with the "already registered" check, so the two always agree.
 */
export function identityKey(name: string, dateOfBirth: string | undefined) {
  // A missing date of birth matches only another missing one.
  return `${name.toLowerCase().replace(/\s+/g, " ").trim()}|${dateOfBirth ?? ""}`;
}

/**
 * Reads the first sheet that has a recognisable header row — a "Name" column at
 * the least, within the first ten rows, so a title above the table is fine. Column order does not matter and unknown columns are skipped
 * (and reported), so an export from another system usually imports as-is.
 */
export function parseStudentWorkbook(
  workbook: ExcelJS.Workbook,
  options: { today?: string } = {},
): ParsedStudentSheet {
  const today = options.today ?? kigaliToday();

  for (const worksheet of workbook.worksheets) {
    const rows = sheetRows(worksheet);
    const header = findHeader(rows);

    if (!header) continue;

    const present = new Set([...header.columns.values()].map((c) => c.field));
    // Only Name is required (2026-12-10): a file without Parent 1 or its
    // phone is read, and those students simply have none.
    const missing = STUDENT_IMPORT_COLUMNS.filter((column) => column.required && !present.has(column.field));

    if (missing.length > 0) {
      return {
        ok: false,
        error: `The "${worksheet.name}" sheet is missing ${missing.length === 1 ? "a required column" : "required columns"}: ${missing
          .map((column) => column.header)
          .join(", ")}.`,
      };
    }

    const body = rows.filter((row) => row.rowNumber > header.headerRow);

    if (body.length === 0) {
      return { ok: false, error: `The "${worksheet.name}" sheet has headers but no students.` };
    }

    if (body.length > MAX_IMPORT_ROWS) {
      return {
        ok: false,
        error: `The file has ${body.length} students. Import at most ${MAX_IMPORT_ROWS} at a time — split it into smaller files.`,
      };
    }

    const seen = new Map<string, number>();

    const parsed = body.map((row) => {
      const { input, problems } = readRow(row.cells, header.columns, today);

      if (input.name) {
        const key = identityKey(input.name, input.dateOfBirth || undefined);
        const earlier = seen.get(key);

        if (earlier !== undefined) {
          problems.row = input.dateOfBirth
            ? `Same name and date of birth as row ${earlier}.`
            : `Same name as row ${earlier}, and neither has a date of birth.`;
        } else {
          seen.set(key, row.rowNumber);
        }
      }

      return { rowNumber: row.rowNumber, input, problems };
    });

    return {
      ok: true,
      sheetName: worksheet.name,
      rows: parsed,
      ignoredHeaders: header.ignored,
    };
  }

  return {
    ok: false,
    error:
      'No sheet in that file has a "Name" column. Files made from the old template, with First name and Last name, are no longer accepted: download the new template and copy the students into it.',
  };
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

export type ImportedStudentData = Omit<
  Prisma.StudentCreateManyInput,
  "id" | "schoolId" | "studentNumber" | "createdAt" | "updatedAt"
>;

export type RegisterResult =
  | { ok: true; created: number; firstNumber: string; lastNumber: string }
  | { ok: false; error: string };

/**
 * Writes every student in one INSERT, numbered in file order.
 *
 * All or nothing: a single `createMany` is one statement, so either every row
 * lands or none does, without holding an interactive transaction open across
 * this database's multi-second round trips.
 *
 * Numbers follow the same rule as single registration — read the highest
 * issued, take the next ones, let the unique index decide. If someone
 * registers a student while the file is being written, the insert collides as
 * a whole, nothing is written, and the batch is renumbered and retried. No
 * lock, as with `createStudentAction`.
 */
export async function registerImportedStudents(
  db: PrismaClient,
  schoolId: string,
  stem: StudentNumberStem,
  students: ImportedStudentData[],
): Promise<RegisterResult> {
  if (students.length === 0) {
    return { ok: false, error: "There are no students to import." };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const highest = await highestIssuedSequence(db, schoolId, stem);

    const numbers = students.map((_student, index) =>
      formatStudentNumber(stem.prefix, stem.startYear, highest + index + 1),
    );

    try {
      const { count } = await db.student.createMany({
        data: students.map((student, index) => ({
          ...student,
          schoolId,
          studentNumber: numbers[index]!,
        })),
      });

      return {
        ok: true,
        created: count,
        firstNumber: numbers[0]!,
        lastNumber: numbers[numbers.length - 1]!,
      };
    } catch (error) {
      const collided =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002";

      if (!collided) throw error;
      // Someone took a number in the meantime; renumber and try again.
    }
  }

  return {
    ok: false,
    error:
      "Could not assign student IDs just now — other students were being registered at the same time. Nothing was imported; try again.",
  };
}

export type ClassImportPlan = {
  classId: string;
  academicYearId: string;
  /** Rows that become new students, in file order. */
  newStudents: ImportedStudentData[];
  /**
   * Registered students the file names, to be moved into this class. Already
   * checked by the caller: in this school, not already active in this class.
   */
  existingStudentIds: string[];
};

export type ClassImportResult =
  | {
      ok: true;
      created: number;
      /** Null when every row was an already-registered student. */
      firstNumber: string | null;
      lastNumber: string | null;
      /** Already-registered students moved into the class. */
      moved: number;
    }
  | { ok: false; error: string };

/**
 * Imports a file into one physical class: registers the new students and
 * enrols them, and moves already-registered students into the class.
 *
 * One interactive transaction, so the whole file lands or none of it does.
 * Moving a registered student follows `enrollExistingStudentAction`: their
 * other enrolment this academic year is ended, not deleted, and returning to a
 * class they were in earlier in the year reactivates that row. Class capacity
 * is deliberately not enforced here (a decision, 2026-10-14); the preview warns.
 *
 * Student numbers follow `registerImportedStudents`: on a clash the whole
 * transaction rolls back and the batch is renumbered.
 */
export async function importStudentsIntoClass(
  db: PrismaClient,
  schoolId: string,
  stem: StudentNumberStem,
  plan: ClassImportPlan,
): Promise<ClassImportResult> {
  const { classId, academicYearId, newStudents, existingStudentIds } = plan;

  if (newStudents.length === 0 && existingStudentIds.length === 0) {
    return { ok: false, error: "There are no students to import." };
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    const highest = await highestIssuedSequence(db, schoolId, stem);

    const numbers = newStudents.map((_student, index) =>
      formatStudentNumber(stem.prefix, stem.startYear, highest + index + 1),
    );

    try {
      await db.$transaction(async (tx) => {
        const created =
          newStudents.length > 0
            ? await tx.student.createManyAndReturn({
                data: newStudents.map((student, index) => ({
                  ...student,
                  schoolId,
                  studentNumber: numbers[index]!,
                })),
                select: { id: true },
              })
            : [];

        let toEnrol = created.map((student) => student.id);

        if (existingStudentIds.length > 0) {
          // Their other class this academic year ends here, history kept.
          await tx.studentClassEnrollment.updateMany({
            where: {
              schoolId,
              academicYearId,
              studentId: { in: existingStudentIds },
              isActive: true,
              NOT: { classId },
            },
            data: { isActive: false, endedAt: new Date() },
          });

          // Back to this class after leaving it earlier in the year: the
          // (student, class, year) row is unique, so it is reactivated.
          const earlier = await tx.studentClassEnrollment.findMany({
            where: { schoolId, classId, academicYearId, studentId: { in: existingStudentIds } },
            select: { id: true, studentId: true },
          });

          if (earlier.length > 0) {
            await tx.studentClassEnrollment.updateMany({
              where: { id: { in: earlier.map((row) => row.id) } },
              data: { isActive: true, endedAt: null },
            });
          }

          const returning = new Set(earlier.map((row) => row.studentId));
          toEnrol = [...toEnrol, ...existingStudentIds.filter((id) => !returning.has(id))];
        }

        if (toEnrol.length > 0) {
          await tx.studentClassEnrollment.createMany({
            data: toEnrol.map((studentId) => ({
              schoolId,
              studentId,
              classId,
              academicYearId,
              isActive: true,
            })),
          });
        }
      }, TRANSACTION_OPTIONS);

      return {
        ok: true,
        created: newStudents.length,
        firstNumber: numbers[0] ?? null,
        lastNumber: numbers[numbers.length - 1] ?? null,
        moved: existingStudentIds.length,
      };
    } catch (error) {
      const collided =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002";

      if (!collided) throw error;
      // Someone took a number, or moved a student, in the meantime: try again.
    }
  }

  return {
    ok: false,
    error:
      "Could not import just now — other students were being registered or moved at the same time. Nothing was imported; try again.",
  };
}
