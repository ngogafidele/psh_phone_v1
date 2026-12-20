import assert from "node:assert/strict";
import { describe, test } from "node:test";

import ExcelJS from "exceljs";

import {
  buildMarksTemplate,
  kindFromTitle,
  parseMarksWorkbook,
  splitHeader,
  workedOutHeaders,
  type MarksImportContext,
} from "../../lib/excel/marks-import.ts";
import { readWorkbook } from "../../lib/excel/read.ts";

const roster = [
  { id: "s1", name: "Aline Uwase", studentNumber: "KHA-0001" },
  { id: "s2", name: "Jean Mugisha", studentNumber: "KHA-0002" },
  { id: "s3", name: "Grace Iradukunda", studentNumber: "KHA-0003" },
];

const general: MarksImportContext = {
  scheme: "CAT_EXAM",
  moduleKind: null,
  weights: { maxMarks: 100, catPercent: 50, scheme: "CAT_EXAM" },
  tests: [{ id: "t1", kind: "CAT", title: "CAT 1", maxScore: 20 }],
  roster,
};

const tvet = (moduleKind: "GENERAL" | "SPECIFIC"): MarksImportContext => ({
  scheme: "TVET",
  moduleKind,
  weights: { maxMarks: 50, catPercent: 50, scheme: "TVET" },
  tests: [{ id: "f1", kind: "FORMATIVE", title: "Formative assessment 1", maxScore: 30 }],
  roster,
});

/** A workbook through bytes and back, as an upload arrives. */
async function roundTrip(workbook: ExcelJS.Workbook) {
  const read = await readWorkbook(new Uint8Array(await workbook.xlsx.writeBuffer()));
  assert.ok(read.ok);
  return read.workbook;
}

async function sheetOf(rows: unknown[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Marks");
  for (const row of rows) sheet.addRow(row);
  return roundTrip(workbook);
}

function okParse(workbook: ExcelJS.Workbook, context: MarksImportContext) {
  const parsed = parseMarksWorkbook(workbook, context);
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.error);
  return parsed;
}

const messages = (parsed: ReturnType<typeof okParse>) => parsed.issues.flatMap((issue) => issue.messages);

describe("splitHeader and kindFromTitle", () => {
  test("reads a title and what it is out of", () => {
    assert.deepEqual(splitHeader("CAT 1 /20"), { title: "CAT 1", maxScore: 20 });
    assert.deepEqual(splitHeader("  Exam/ 60 "), { title: "Exam", maxScore: 60 });
    assert.deepEqual(splitHeader("CAT 1"), { title: "CAT 1", maxScore: null });
    assert.ok("error" in splitHeader("CAT 1 /12.5"));
  });

  test("reads the kind from how the title starts", () => {
    assert.equal(kindFromTitle("CAT 3"), "CAT");
    assert.equal(kindFromTitle("exam"), "EXAM");
    assert.equal(kindFromTitle("Formative assessment 2"), "FORMATIVE");
    assert.equal(kindFromTitle("Integrated project"), "INTEGRATED");
    assert.equal(kindFromTitle("Comprehensive"), "COMPREHENSIVE");
    assert.equal(kindFromTitle("Category"), null);
    assert.equal(kindFromTitle("Homework"), null);
  });
});

describe("parseMarksWorkbook: the template comes back", () => {
  test("the template, filled in, gives its marks; names and # are skipped", async () => {
    const workbook = buildMarksTemplate({
      schoolName: "Kigali Heights",
      subjectName: "Mathematics",
      className: "S1 A",
      termName: "Term 1",
      academicYearName: "2026",
      scheme: "CAT_EXAM",
      moduleKind: null,
      tests: general.tests,
      roster,
      scores: { "t1:s1": 15 },
    });
    const marks = workbook.getWorksheet("Marks")!;
    // Header row, then the students: fill in Jean's mark.
    marks.eachRow((row) => {
      if (row.getCell(2).value === "KHA-0002") row.getCell(4).value = 18;
    });

    const parsed = okParse(await roundTrip(workbook), general);
    assert.deepEqual(parsed.issues, []);
    assert.equal(parsed.students, 3);
    assert.deepEqual(parsed.filled.map((t) => t.id), ["t1"]);
    assert.deepEqual(
      parsed.cells.map((c) => [c.studentId, c.target, c.score]),
      [["s1", "t1", 15], ["s2", "t1", 18]],
    );
    assert.deepEqual(parsed.ignoredHeaders, ["#", "Name"]);
  });

  test("one assessment's template has only its column, and a new one comes back as new", async () => {
    const context = {
      ...tvet("SPECIFIC"),
      tests: [
        { id: "f1", kind: "FORMATIVE" as const, title: "Formative assessment 1", maxScore: 30 },
        { id: "c1", kind: "COMPREHENSIVE" as const, title: "Comprehensive assessment 1", maxScore: 50 },
      ],
    };
    const template = (test: (typeof context.tests)[number] | { id: string; kind: "FORMATIVE"; title: string; maxScore: number }, isNew: boolean) =>
      buildMarksTemplate({
        schoolName: "Kigali Heights",
        subjectName: "Electrical installation",
        className: "L4 ELT",
        termName: "Term 1",
        academicYearName: "2026-2027",
        scheme: "TVET",
        moduleKind: "SPECIFIC",
        tests: [test],
        roster,
        scores: { "f1:s1": 25, "c1:s1": 40 },
        single: { isNew },
      });

    // An existing one: its column alone, holding its marks so far.
    const existing = template(context.tests[0], false);
    const header = (workbook: ExcelJS.Workbook) => {
      let found: unknown[] = [];
      workbook.getWorksheet("Marks")!.eachRow((row) => {
        if (row.getCell(2).value === "Student ID") found = (row.values as unknown[]).slice(1);
      });
      return found;
    };
    assert.deepEqual(header(existing), ["#", "Student ID", "Name", "Formative assessment 1 /30"]);
    existing.getWorksheet("Marks")!.eachRow((row) => {
      if (row.getCell(2).value === "KHA-0002") row.getCell(4).value = 21;
    });
    const parsedExisting = okParse(await roundTrip(existing), context);
    assert.deepEqual(parsedExisting.filled.map((t) => t.id), ["f1"]);
    assert.deepEqual(parsedExisting.cells.map((c) => [c.studentId, c.target, c.score]), [["s1", "f1", 25], ["s2", "f1", 21]]);

    // A new one: named as the Add button would, added by the upload.
    const fresh = template({ id: "new", kind: "FORMATIVE", title: "Formative assessment 2", maxScore: 20 }, true);
    assert.deepEqual(header(fresh), ["#", "Student ID", "Name", "Formative assessment 2 /20"]);
    fresh.getWorksheet("Marks")!.eachRow((row) => {
      if (row.getCell(2).value === "KHA-0003") row.getCell(4).value = 17;
    });
    const parsedNew = okParse(await roundTrip(fresh), context);
    assert.deepEqual(parsedNew.issues, []);
    assert.deepEqual(parsedNew.newAssessments, [{ title: "Formative assessment 2", kind: "FORMATIVE", maxScore: 20 }]);
    assert.deepEqual(parsedNew.cells.map((c) => [c.studentId, c.target, c.score]), [["s3", "new:0", 17]]);
  });

  test("an empty cell changes nothing", async () => {
    const parsed = okParse(await sheetOf([["Student ID", "CAT 1 /20"], ["KHA-0001", null], ["KHA-0002", " "]]), general);
    assert.deepEqual(parsed.cells, []);
    assert.deepEqual(parsed.issues, []);
  });

  test("finds the header below title lines, and matches IDs whatever their case", async () => {
    const parsed = okParse(
      await sheetOf([["Mathematics · S1 A"], ["Term 1"], [], ["Name", "Student ID", "CAT 1"], ["Aline", "kha-0001", 12]]),
      general,
    );
    assert.deepEqual(parsed.cells.map((c) => [c.studentId, c.score]), [["s1", 12]]);
  });
});

describe("parseMarksWorkbook: marks are checked", () => {
  test("refuses a mark over the maximum, a fraction, and text", async () => {
    const parsed = okParse(
      await sheetOf([["Student ID", "CAT 1 /20"], ["KHA-0001", 21], ["KHA-0002", 12.5], ["KHA-0003", "absent"]]),
      general,
    );
    assert.deepEqual(messages(parsed), [
      'CAT 1 /20: "21" must be at most 20.',
      'CAT 1 /20: "12.5" must be a whole number.',
      'CAT 1 /20: "absent" must be a whole number.',
    ]);
    assert.deepEqual(parsed.cells, []);
  });

  test("an unknown ID, a repeated student, or marks with no ID", async () => {
    const parsed = okParse(
      await sheetOf([["Student ID", "CAT 1 /20"], ["KHA-0009", 10], ["KHA-0001", 10], ["KHA-0001", 11], [null, 7]]),
      general,
    );
    assert.deepEqual(
      parsed.issues.map((issue) => [issue.row, issue.messages[0]]),
      [
        [2, "Student ID KHA-0009 is not on this class's list for the term."],
        [4, "Aline Uwase (KHA-0001) is also on row 3."],
        [5, "Marks with no Student ID."],
      ],
    );
  });

  test("a column whose maximum disagrees with the sheet's is refused", async () => {
    const parsed = okParse(await sheetOf([["Student ID", "CAT 1 /25"], ["KHA-0001", 10]]), general);
    assert.match(messages(parsed)[0], /out of 20 on the sheet, but this column says 25/);
  });

  test("a file with no Student ID column, or no assessment column, is refused whole", async () => {
    const noId = parseMarksWorkbook(await sheetOf([["Name", "CAT 1 /20"], ["Aline", 10]]), general);
    assert.equal(noId.ok, false);
    const noTests = parseMarksWorkbook(await sheetOf([["Student ID", "Name"], ["KHA-0001", "Aline"]]), general);
    assert.ok(!noTests.ok && /no assessment columns/.test(noTests.error));
  });
});

describe("parseMarksWorkbook: new assessments", () => {
  test("a new column adds an assessment of the kind its title names", async () => {
    const parsed = okParse(
      await sheetOf([["Student ID", "CAT 1 /20", "CAT 2 /30", "Exam /60"], ["KHA-0001", 10, 25, 50], ["KHA-0002", null, 20, null]]),
      general,
    );
    assert.deepEqual(parsed.issues, []);
    assert.deepEqual(parsed.newAssessments, [
      { title: "CAT 2", kind: "CAT", maxScore: 30 },
      { title: "Exam", kind: "EXAM", maxScore: 60 },
    ]);
    assert.deepEqual(
      parsed.cells.map((c) => [c.studentId, c.target, c.score]),
      [["s1", "t1", 10], ["s1", "new:0", 25], ["s1", "new:1", 50], ["s2", "new:0", 20]],
    );
  });

  test("a new column with no marks is left out, and the others keep their places", async () => {
    const parsed = okParse(await sheetOf([["Student ID", "CAT 2 /30", "CAT 3 /10"], ["KHA-0001", null, 8]]), general);
    assert.deepEqual(parsed.newAssessments, [{ title: "CAT 3", kind: "CAT", maxScore: 10 }]);
    assert.deepEqual(parsed.cells.map((c) => c.target), ["new:0"]);
    assert.deepEqual(parsed.ignoredHeaders, ["CAT 2 /30 (no marks)"]);
  });

  test("a title naming no kind, a missing maximum, a second exam, a repeated title", async () => {
    const withExam = { ...general, tests: [...general.tests, { id: "e1", kind: "EXAM" as const, title: "Final", maxScore: 60 }] };
    const parsed = okParse(
      await sheetOf([["Student ID", "Homework /10", "CAT 2", "Exam /50", "CAT 3 /5", "cat 3 /5"], ["KHA-0001", 1, 2, 3, 4, 5]]),
      withExam,
    );
    const found = messages(parsed);
    assert.match(found[0], /"Homework" is not an assessment on this sheet\. A new one must start with CAT or Exam/);
    assert.match(found[1], /"CAT 2" is new: say what it is out of/);
    assert.match(found[2], /one exam, and already has it/);
    assert.match(found[3], /"cat 3" has two columns/);
  });

  test("a CAT/exam sheet refuses a TVET kind, and a TVET sheet a CAT", async () => {
    const onGeneral = okParse(await sheetOf([["Student ID", "Formative 2 /10"], ["KHA-0001", 1]]), general);
    assert.match(messages(onGeneral)[0], /this sheet takes CATs and an exam/);
    const onTvet = okParse(await sheetOf([["Student ID", "CAT 1 /10"], ["KHA-0001", 1]]), tvet("SPECIFIC"));
    assert.match(messages(onTvet)[0], /not CATs or an exam/);
  });

  test("a TVET module names the kinds it takes, with an 'or'", async () => {
    const parsed = okParse(await sheetOf([["Student ID", "Homework /10"], ["KHA-0001", 1]]), tvet("GENERAL"));
    assert.match(messages(parsed)[0], /must start with Formative assessment or Comprehensive assessment, as in/);
  });

  test("integrated assessment is for specific modules only", async () => {
    const rows = [["Student ID", "Integrated assessment 1 /40"], ["KHA-0001", 30]];
    const onGeneral = okParse(await sheetOf(rows), tvet("GENERAL"));
    assert.match(messages(onGeneral)[0], /integrated assessments are for specific modules only/);
    const onSpecific = okParse(await sheetOf(rows), tvet("SPECIFIC"));
    assert.deepEqual(onSpecific.issues, []);
    assert.deepEqual(onSpecific.newAssessments, [{ title: "Integrated assessment 1", kind: "INTEGRATED", maxScore: 40 }]);
  });
});

describe("parseMarksWorkbook: the sheet's own download comes back", () => {
  test("its worked-out CAT, Exam and Total columns are skipped", async () => {
    const parsed = okParse(
      await sheetOf([
        ["#", "Student ID", "Name", "CAT 1 /20", ...workedOutHeaders(general.weights)],
        [1, "KHA-0001", "Aline", 15, 37.5, null, null],
      ]),
      general,
    );
    assert.deepEqual(parsed.issues, []);
    assert.deepEqual(parsed.newAssessments, []);
    assert.deepEqual(parsed.cells.map((c) => [c.target, c.score]), [["t1", 15]]);
    assert.deepEqual(workedOutHeaders(general.weights), ["CAT /50", "Exam /50", "Total /100"]);
  });

  test("a TVET module's worked-out kinds and Mark are skipped too", async () => {
    const context = tvet("SPECIFIC");
    const parsed = okParse(
      await sheetOf([["Student ID", "Formative assessment 1 /30", ...workedOutHeaders(context.weights)], ["KHA-0001", 24, 40, null, null, 40]]),
      context,
    );
    assert.deepEqual(parsed.issues, []);
    assert.deepEqual(parsed.cells.map((c) => [c.target, c.score]), [["f1", 24]]);
  });

  test("without the Total column, an 'Exam /50' column is a new exam", async () => {
    const parsed = okParse(await sheetOf([["Student ID", "Exam /50"], ["KHA-0001", 40]]), general);
    assert.deepEqual(parsed.newAssessments, [{ title: "Exam", kind: "EXAM", maxScore: 50 }]);
  });
});
