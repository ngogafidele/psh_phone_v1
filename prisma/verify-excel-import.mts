/**
 * Checks for the Excel import and export plumbing.
 *
 * Offline: the template, the file gate (signature, size, emptiness), header
 * detection, cell normalisation — dates in every shape a school sends them,
 * genders, statuses, numeric phones, rich text, formulas — in-file duplicates,
 * the row cap, and the export helpers.
 *
 * Database: the real bulk write (`registerImportedStudents`) against the seeded
 * Kigali school, under a stem no real student number can have — sequential
 * numbering, continuation from the highest issued, and the collision retry,
 * which must leave no half-written batch behind.
 *
 * Everything it creates, it removes again — on entry as well as exit.
 *
 *   node prisma/verify-excel-import.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";
import ExcelJS from "exceljs";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { MAX_IMPORT_BYTES, readWorkbook } from "../lib/excel/read.ts";
import {
  buildStudentImportTemplate,
  kigaliToday,
  MAX_IMPORT_ROWS,
  parseStudentWorkbook,
  importStudentsIntoClass,
  registerImportedStudents,
  type ImportedStudentData,
  type ParsedStudentRow,
} from "../lib/excel/student-import.ts";
import {
  addTableSheet,
  createWorkbook,
  safeSheetName,
  toKigaliWallClock,
  workbookToBuffer,
} from "../lib/excel/workbook.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { Gender, StudentStatus } from "../lib/generated/prisma/enums.ts";
import { importStudentSchema } from "../lib/schemas/students.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

/** Letters-only like a real prefix, but no seeded school uses it. */
const STEM = { prefix: "ZZXL", startYear: 2099 };
const NUMBER_PREFIX = `${STEM.prefix}${STEM.startYear}`;

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

const CLASS_MARK = "ZZ-XL";

async function cleanup() {
  // Students first; their enrolments cascade, then the test classes can go.
  await withRetry(() =>
    prisma.student.deleteMany({ where: { studentNumber: { startsWith: NUMBER_PREFIX } } }),
  );
  await withRetry(() =>
    prisma.physicalClass.deleteMany({ where: { name: { startsWith: CLASS_MARK } } }),
  );
}

/** Round-trips a workbook through bytes, as an upload does. */
async function reload(workbook: ExcelJS.Workbook) {
  const bytes = new Uint8Array(await workbookToBuffer(workbook));
  const read = await readWorkbook(bytes);
  if (!read.ok) throw new Error(read.error);
  return read.workbook;
}

function sheetWith(rows: unknown[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Pupils");
  for (const row of rows) sheet.addRow(row);
  return { workbook, sheet };
}

const TODAY = "2026-09-26";

function parsedRows(result: ReturnType<typeof parseStudentWorkbook>): ParsedStudentRow[] {
  if (!result.ok) throw new Error(result.error);
  return result.rows;
}

// ---------------------------------------------------------------------------
console.log("File gate");

{
  const empty = await readWorkbook(new Uint8Array());
  ok("an empty upload is refused", !empty.ok);

  const csv = await readWorkbook(new TextEncoder().encode("First name,Last name\nA,B\n"));
  ok("a CSV renamed .xlsx is refused by signature", !csv.ok && /not an Excel/.test(csv.error));

  const huge = new Uint8Array(MAX_IMPORT_BYTES + 1);
  huge.set([0x50, 0x4b, 0x03, 0x04]);
  const big = await readWorkbook(huge);
  ok("a file over the size cap is refused before parsing", !big.ok && /2 MB/.test(big.error));

  const corrupt = new Uint8Array(64);
  corrupt.set([0x50, 0x4b, 0x03, 0x04]);
  const broken = await readWorkbook(corrupt);
  ok("a damaged zip is refused, not thrown", !broken.ok);
}

// ---------------------------------------------------------------------------
console.log("Template");

{
  const template = await reload(buildStudentImportTemplate("Verify School"));
  const sheet = template.getWorksheet("Students");

  ok("has a Students sheet and an Instructions sheet", Boolean(sheet) && Boolean(template.getWorksheet("Instructions")));
  ok(
    "headers are in form order, required ones starred",
    sheet?.getRow(1).getCell(1).value === "Name *" &&
      sheet?.getRow(1).getCell(2).value === "Gender" &&
      sheet?.getRow(1).getCell(8).value === "Parent 1" &&
      sheet?.getRow(1).getCell(9).value === "Parent 1 phone",
  );
  ok(
    "Gender carries a dropdown",
    sheet?.getCell("B2").dataValidation?.type === "list",
  );

  const parsed = parseStudentWorkbook(template, { today: TODAY });
  ok("a blank template reports no students rather than importing nothing", !parsed.ok && /no students/.test(parsed.error));

  // Filled in the way a user would, then re-read.
  sheet!.addRow(["Uwase Aline", "Female", new Date(Date.UTC(2014, 0, 31)), null, null, null, null, "Uwase Marie", "0788123456", "Uwase Jean", "0788999000", "Gasabo", "Kacyiru", "Kamatamu", "Amahoro"]);
  const filled = parsedRows(parseStudentWorkbook(await reload(template), { today: TODAY }));

  ok("a filled template reads back one row", filled.length === 1);
  ok(
    "and reads it correctly",
    filled[0]?.input.name === "Uwase Aline" &&
      filled[0]?.input.gender === Gender.FEMALE &&
      filled[0]?.input.dateOfBirth === "2014-01-31" &&
      filled[0]?.input.parent1Phone === "0788123456" &&
      filled[0]?.input.parent2Name === "Uwase Jean" &&
      filled[0]?.input.parent2Phone === "0788999000" &&
      filled[0]?.input.district === "Gasabo" &&
      filled[0]?.input.sector === "Kacyiru" &&
      filled[0]?.input.cell === "Kamatamu" &&
      filled[0]?.input.village === "Amahoro",
    JSON.stringify(filled[0]?.input),
  );
  ok("a blank admission date becomes today", filled[0]?.input.admissionDate === TODAY);
}

// ---------------------------------------------------------------------------
console.log("Parsing");

{
  const { workbook } = sheetWith([
    ["Kigali Heights — intake list"],
    [],
    // Reordered, aliased, with an unknown column and a title above.
    ["Full name", "Sex", "DOB", "Class", "Parent 1 phone", "Status", "Parent 1"],
    ["Mugisha Eric", "M", new Date(Date.UTC(2013, 4, 3)), "S1 A", 788111222, ""],
    [{ richText: [{ text: "Ineza " }, { text: "Grace" }] }, "girl", "31/01/2014", "S1 A", "0788 333 444", "graduated"],
    ["Habimana Jean", "Male", "2014-02-31", "S1 B", null, null],
    ["Keza Diane", "x", 41640, "S1 B", null, "expelled"],
    // The same person, typed with other capitals and spacing.
    ["mugisha   ERIC", "M", "03/05/2013", "S1 A", null, null],
    [null, null, null, null, null, null],
    [{ formula: 'CONCAT("Nshuti ","Paul")', result: "Nshuti Paul" }, "Male", "5.6.2012", null, null, null],
  ]);

  const result = parseStudentWorkbook(await reload(workbook), { today: TODAY });

  ok("finds the header below a title row", result.ok && result.sheetName === "Pupils");
  ok("reports the column it does not import", result.ok && result.ignoredHeaders.includes("Class"));

  const rows = parsedRows(result);
  const [eric, grace, jean, diane, ericAgain, paul] = rows;

  ok("skips a wholly blank row", rows.length === 6, `${rows.length} rows`);
  ok("row numbers are Excel's, for error messages", eric?.rowNumber === 4 && paul?.rowNumber === 10);
  ok("aliases map: Full name / Sex / DOB", eric?.input.name === "Mugisha Eric" && eric?.input.gender === Gender.MALE);
  ok("a date cell reads as YYYY-MM-DD", eric?.input.dateOfBirth === "2013-05-03");
  ok("a phone Excel stored as a number gets its leading 0 back", eric?.input.parent1Phone === "0788111222", eric?.input.parent1Phone);
  ok("\"M\" and \"girl\" are genders", eric?.input.gender === Gender.MALE && grace?.input.gender === Gender.FEMALE);
  ok("day-first text dates read day-first", grace?.input.dateOfBirth === "2014-01-31");
  ok("a status word is mapped", grace?.input.status === StudentStatus.GRADUATED);
  ok("a blank status is left for the schema default", eric?.input.status === undefined);
  ok("a blank cell in a known column is \"\", as the form posts it", jean?.input.parent1Phone === "");
  ok("a column the file lacks stays absent", !("email" in (eric?.input ?? {})));
  ok("31 February is refused, not rolled into March", Boolean(jean?.problems.dateOfBirth) && jean?.input.dateOfBirth === undefined);
  ok("an unknown gender is a problem", Boolean(diane?.problems.gender));
  ok("an unknown status is a problem", Boolean(diane?.problems.status));
  ok("a bare date serial reads as a date", diane?.input.dateOfBirth === "2014-01-01", diane?.input.dateOfBirth);
  ok("the same person twice is flagged on the second row", /row 4/.test(ericAgain?.problems.row ?? "") && !eric?.problems.row);
  ok("rich text and formula results are read as text", grace?.input.name === "Ineza Grace" && paul?.input.name === "Nshuti Paul");
  ok("dotted dates read too", paul?.input.dateOfBirth === "2012-06-05");
}

{
  // Only Name is required (2026-12-10): a file with no Parent 1 columns is read.
  const { workbook } = sheetWith([["Name", "Gender"], ["A B", "Male"]]);
  const result = parseStudentWorkbook(await reload(workbook));
  ok("a file with no Parent 1 or Parent 1 phone column is read", result.ok, result.ok ? "ok" : result.error);
}

{
  const { workbook } = sheetWith([["Gender", "Parent 1"], ["Male", "Uwase Marie"]]);
  const result = parseStudentWorkbook(await reload(workbook));
  ok("a file with no Name column is refused, naming it", !result.ok && /Name/.test(result.error), result.ok ? "ok" : result.error);
}

{
  // A school list with the parent's phone but no Parent 1 column at all:
  // since 2026-12-10 their Parent 1 stays empty (it was "Guardian" before).
  const { workbook } = sheetWith([
    ["No.", "Name", "District", "Parent 1 Phone"],
    [1, "Ruzamba Yvan", "Rubavu", "0787010524"],
    [2, "Giza Sabra", "Rubavu", "0782848158"],
  ]);
  const result = parseStudentWorkbook(await reload(workbook), { today: TODAY });
  const rows = parsedRows(result);
  ok("with no Parent 1 column the file is still read", result.ok && rows.length === 2);
  ok("and no row is given a Parent 1", rows.every((row) => !("parent1Name" in row.input)));
  ok("the phone is kept as written", rows[0]?.input.parent1Phone === "0787010524");
}

{
  // A Parent 1 column that is there but blank in a row: the schema accepts it.
  const { workbook } = sheetWith([
    ["Name", "Parent 1", "Parent 1 phone"],
    ["Uwase Aline", "", "0788123456"],
  ]);
  const result = parseStudentWorkbook(await reload(workbook), { today: TODAY });
  const [row] = parsedRows(result);
  ok("a blank Parent 1 cell is read as blank", result.ok && row?.input.parent1Name === "");
  const accepted = importStudentSchema.safeParse(row?.input);
  ok("and the import's schema accepts it as no Parent 1", accepted.success && accepted.data.parent1Name === undefined);
}

{
  // Name, Parent 1 and Parent 1 phone only: everything else omitted.
  const { workbook } = sheetWith([
    ["Name", "Parent 1", "Parent 1 phone"],
    ["Uwase Aline", "Uwase Marie", "0788123456"],
    ["Uwase Aline", "Uwase Marie", "0788123456"],
  ]);
  const result = parseStudentWorkbook(await reload(workbook), { today: TODAY });
  const [first, second] = parsedRows(result);
  ok("a file with only Name, Parent 1 and Parent 1 phone is read", result.ok && first?.input.name === "Uwase Aline");
  ok("the omitted columns stay absent", first !== undefined && !("gender" in first.input) && !("dateOfBirth" in first.input));
  ok("the same name twice without dates is still flagged", /row 2/.test(second?.problems.row ?? ""), second?.problems.row);
}

{
  // Address columns in any order, one of them under the Kinyarwanda word.
  const { workbook } = sheetWith([
    ["Name", "Gender", "Date of birth", "Umudugudu", "Cell", "Sector", "District", "Parent 1", "Parent 1 phone"],
    ["Uwase Aline", "Female", "31/01/2014", "Amahoro", "Kamatamu", "Kacyiru", "Gasabo", "Uwase Marie", "0788123456"],
  ]);
  const [row] = parsedRows(parseStudentWorkbook(await reload(workbook), { today: TODAY }));
  ok(
    "the address levels are read, Umudugudu as Village",
    row?.input.village === "Amahoro" && row?.input.cell === "Kamatamu" &&
      row?.input.sector === "Kacyiru" && row?.input.district === "Gasabo",
    JSON.stringify(row?.input),
  );
}

{
  const { workbook } = sheetWith([["Age", "Class"], [3, "S1"]]);
  const result = parseStudentWorkbook(await reload(workbook));
  ok("a sheet with no Name column is refused", !result.ok && /"Name" column/.test(result.error));
}

{
  // A file made from the old template: First name / Last name, no Name.
  const { workbook } = sheetWith([
    ["First name", "Middle name", "Last name", "Gender", "Date of birth", "Guardian phone"],
    ["Aline", null, "Uwase", "Female", "31/01/2014", "0788123456"],
  ]);
  const result = parseStudentWorkbook(await reload(workbook));
  ok("an old-template file is refused, pointing to the new template", !result.ok && /old template/.test(result.error));
}

{
  const { workbook, sheet } = sheetWith([["Name", "Parent 1", "Parent 1 phone"]]);
  for (let i = 0; i <= MAX_IMPORT_ROWS; i++) sheet.addRow([`L${i} F${i}`, "P", "0788123456"]);
  const result = parseStudentWorkbook(await reload(workbook));
  ok(`more than ${MAX_IMPORT_ROWS} rows is refused whole`, !result.ok && /at most/.test(result.error));
}

ok("today is a Kigali calendar date", /^\d{4}-\d{2}-\d{2}$/.test(kigaliToday()));
ok(
  "Kigali is two hours ahead of UTC",
  kigaliToday(new Date("2026-09-26T22:30:00Z")) === "2026-09-27",
);

// ---------------------------------------------------------------------------
console.log("Export helpers");

{
  ok("sheet names drop forbidden characters and fit 31", safeSheetName("S1 A/B: [Term 1] — very long name indeed") .length <= 31 && !/[[\]:/]/.test(safeSheetName("a/b:c[d]")));
  ok("times are shifted to Kigali wall clock", toKigaliWallClock(new Date("2026-01-01T10:00:00Z"))?.toISOString() === "2026-01-01T12:00:00.000Z");

  const workbook = createWorkbook("Verify");
  addTableSheet(workbook, {
    name: "Rows",
    title: "Title",
    meta: ["one", null, "two"],
    columns: [
      { header: "ID", width: 10, value: (r: { id: string }) => r.id, format: "text" },
      { header: "When", width: 12, value: () => new Date(Date.UTC(2014, 0, 31)), format: "date" },
    ],
    rows: [{ id: "0012" }, { id: "0013" }],
    footnote: "Truncated.",
  });
  const back = await reload(workbook);
  const sheet = back.getWorksheet("Rows")!;
  ok("header row sits under the title and meta lines", sheet.getRow(5).getCell(1).value === "ID");
  ok("text IDs keep their leading zeros", sheet.getRow(6).getCell(1).value === "0012");
  ok("dates are written as date cells", sheet.getRow(6).getCell(2).value instanceof Date);
  ok("the footnote follows the table", sheet.getRow(9).getCell(1).value === "Truncated.");
}

// ---------------------------------------------------------------------------
console.log("Bulk write (database)");

const kigali = await prisma.school.findUniqueOrThrow({ where: { slug: "kigali-heights-academy" } });

function student(n: number): ImportedStudentData {
  return {
    name: `Import${n} Verify`,
    gender: n % 2 ? Gender.MALE : Gender.FEMALE,
    dateOfBirth: new Date(Date.UTC(2013, 0, n)),
    admissionDate: new Date(Date.UTC(2026, 8, 1)),
    status: StudentStatus.ACTIVE,
  };
}

try {
  await cleanup();

  const first = await registerImportedStudents(prisma, kigali.id, STEM, [student(1), student(2), student(3)]);
  ok(
    "numbers are issued in file order from 0001",
    first.ok && first.created === 3 && first.firstNumber === `${NUMBER_PREFIX}0001` && first.lastNumber === `${NUMBER_PREFIX}0003`,
    first.ok ? `${first.firstNumber}–${first.lastNumber}` : first.error,
  );

  const rows = await prisma.student.findMany({
    where: { studentNumber: { startsWith: NUMBER_PREFIX } },
    orderBy: { studentNumber: "asc" },
  });
  ok("rows carry the resolved school", rows.every((row) => row.schoolId === kigali.id));
  ok("the first row got the first number", rows[0]?.name === "Import1 Verify" && rows[2]?.name === "Import3 Verify");

  const second = await registerImportedStudents(prisma, kigali.id, STEM, [student(4)]);
  ok("a later import continues from the highest issued", second.ok && second.firstNumber === `${NUMBER_PREFIX}0004`);

  // A registration lands between reading the highest number and writing: the
  // stale read makes the whole batch collide, and it must renumber and retry.
  let reads = 0;
  const racing = new Proxy(prisma, {
    get(target, property, receiver) {
      if (property !== "student") return Reflect.get(target, property, receiver);
      return new Proxy(target.student, {
        get(model, method, modelReceiver) {
          if (method === "findMany") {
            return async (...args: Parameters<typeof model.findMany>) => {
              reads += 1;
              // First read is stale: it has not seen the four already issued.
              return reads === 1 ? [] : model.findMany(...args);
            };
          }
          return Reflect.get(model, method, modelReceiver);
        },
      });
    },
  });

  const raced = await registerImportedStudents(racing, kigali.id, STEM, [student(5), student(6)]);
  const afterRace = await prisma.student.count({ where: { studentNumber: { startsWith: NUMBER_PREFIX } } });

  ok("a collision renumbers and retries", raced.ok && raced.firstNumber === `${NUMBER_PREFIX}0005` && reads === 2, raced.ok ? raced.firstNumber : raced.error);
  ok("the failed attempt left no half-written batch", afterRace === 6, `${afterRace} rows`);

  const nothing = await registerImportedStudents(prisma, kigali.id, STEM, []);
  ok("an empty batch is refused", !nothing.ok);

  // -------------------------------------------------------------------------
  console.log("Import into a class (database)");

  const year = await prisma.academicYear.findFirstOrThrow({
    where: { schoolId: kigali.id },
    orderBy: { startDate: "desc" },
  });
  const makeClass = (suffix: string) =>
    prisma.physicalClass.create({
      data: {
        schoolId: kigali.id,
        academicYearId: year.id,
        name: `${CLASS_MARK} ${suffix}`,
        level: "Senior 1",
        capacity: 2,
      },
    });
  const classA = await makeClass("A");
  const classB = await makeClass("B");
  const activeIn = (classId: string) =>
    prisma.studentClassEnrollment.findMany({
      where: { classId, isActive: true },
      select: { studentId: true },
    });

  // Import1 and Import2 (registered above) start in class B.
  const [one, two] = rows;
  await prisma.studentClassEnrollment.createMany({
    data: [one!, two!].map((s) => ({
      schoolId: kigali.id,
      studentId: s.id,
      classId: classB.id,
      academicYearId: year.id,
      isActive: true,
    })),
  });

  const intoA = await importStudentsIntoClass(prisma, kigali.id, STEM, {
    classId: classA.id,
    academicYearId: year.id,
    newStudents: [student(7), student(8)],
    existingStudentIds: [one!.id, two!.id],
  });
  ok(
    "new students are registered and registered ones moved, in one go",
    intoA.ok && intoA.created === 2 && intoA.moved === 2,
    intoA.ok ? `${intoA.created} new, ${intoA.moved} moved` : intoA.error,
  );
  ok("the class holds all four, over its capacity of 2", (await activeIn(classA.id)).length === 4);
  ok("the moved students left their old class", (await activeIn(classB.id)).length === 0);
  ok(
    "and that enrolment was ended, not deleted",
    (await prisma.studentClassEnrollment.count({
      where: { classId: classB.id, isActive: false, endedAt: { not: null } },
    })) === 2,
  );

  // Back to class B, where they were earlier this year: the row is reactivated.
  const back = await importStudentsIntoClass(prisma, kigali.id, STEM, {
    classId: classB.id,
    academicYearId: year.id,
    newStudents: [],
    existingStudentIds: [one!.id],
  });
  ok(
    "a return to an earlier class reactivates its row instead of adding one",
    back.ok && back.created === 0 && back.firstNumber === null &&
      (await prisma.studentClassEnrollment.count({ where: { classId: classB.id, studentId: one!.id } })) === 1 &&
      (await activeIn(classB.id)).length === 1,
  );
  ok(
    "and the student is active in exactly one class this year",
    (await prisma.studentClassEnrollment.count({
      where: { studentId: one!.id, academicYearId: year.id, isActive: true },
    })) === 1,
  );

  // All or nothing: an unknown student id fails the enrolment, and the new
  // students written before it in the same transaction must not remain.
  const before = await prisma.student.count({ where: { studentNumber: { startsWith: NUMBER_PREFIX } } });
  const broken = await importStudentsIntoClass(prisma, kigali.id, STEM, {
    classId: classA.id,
    academicYearId: year.id,
    newStudents: [student(9)],
    existingStudentIds: ["no-such-student"],
  }).catch((error: unknown) => ({ ok: false as const, error: String(error).slice(0, 80) }));
  const after = await prisma.student.count({ where: { studentNumber: { startsWith: NUMBER_PREFIX } } });
  ok("a failure inside the import writes nothing", !broken.ok && after === before, `${before} → ${after}`);

  const empty = await importStudentsIntoClass(prisma, kigali.id, STEM, {
    classId: classA.id,
    academicYearId: year.id,
    newStudents: [],
    existingStudentIds: [],
  });
  ok("an empty class import is refused", !empty.ok);
} finally {
  await cleanup().catch((error) => {
    console.error("CLEANUP FAILED — students numbered", NUMBER_PREFIX, "may remain", error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
