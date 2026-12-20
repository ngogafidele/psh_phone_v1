import assert from "node:assert/strict";
import { describe, test } from "node:test";

import ExcelJS from "exceljs";

import {
  MAX_IMPORT_BYTES,
  cellDate,
  cellText,
  isBlank,
  normaliseHeader,
  plainValue,
  readWorkbook,
  sheetRows,
} from "../../lib/excel/read.ts";

async function xlsxBytes(build: (sheet: ExcelJS.Worksheet) => void) {
  const workbook = new ExcelJS.Workbook();
  build(workbook.addWorksheet("Students"));

  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

const failure = (result: Awaited<ReturnType<typeof readWorkbook>>) =>
  result.ok ? "(accepted)" : result.error;

describe("readWorkbook: the upload gate", () => {
  test("refuses an empty file", async () => {
    assert.equal(failure(await readWorkbook(new Uint8Array())), "That file is empty.");
  });

  test("refuses a file over 2 MB before parsing it", async () => {
    const bytes = new Uint8Array(MAX_IMPORT_BYTES + 1);
    bytes.set([0x50, 0x4b, 0x03, 0x04]);

    assert.match(failure(await readWorkbook(bytes)), /larger than 2 MB/);
  });

  test("checks the bytes, so a renamed CSV is refused", async () => {
    const csv = new TextEncoder().encode("First name,Last name\nAline,Uwase\n");

    assert.match(failure(await readWorkbook(csv)), /not an Excel \(\.xlsx\) file/);
  });

  test("a zip that is not a workbook is refused, not thrown", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6]);

    assert.match(failure(await readWorkbook(bytes)), /could not be read as a spreadsheet/);
  });

  test("accepts a real workbook", async () => {
    const bytes = await xlsxBytes((sheet) => sheet.addRow(["First name"]));

    assert.equal((await readWorkbook(bytes)).ok, true);
  });
});

describe("sheetRows", () => {
  test("drops blank rows but keeps Excel's row numbers", async () => {
    const bytes = await xlsxBytes((sheet) => {
      sheet.getRow(1).values = ["First name", "Last name"];
      sheet.getRow(2).values = ["Aline", "Uwase"];
      sheet.getRow(3).values = ["   ", null as unknown as string];
      sheet.getRow(4).values = ["Eric", "Habimana"];
    });

    const result = await readWorkbook(bytes);
    assert.ok(result.ok);

    const rows = sheetRows(result.workbook.worksheets[0]!);

    assert.deepEqual(
      rows.map((row) => [row.rowNumber, row.cells]),
      [
        [1, ["First name", "Last name"]],
        [2, ["Aline", "Uwase"]],
        [4, ["Eric", "Habimana"]],
      ],
    );
  });

  test("fills gaps between cells with null", async () => {
    const bytes = await xlsxBytes((sheet) => {
      sheet.getCell("A1").value = "a";
      sheet.getCell("C1").value = "c";
    });

    const result = await readWorkbook(bytes);
    assert.ok(result.ok);

    assert.deepEqual(sheetRows(result.workbook.worksheets[0]!)[0]!.cells, ["a", null, "c"]);
  });
});

describe("plainValue", () => {
  test("passes plain values through", () => {
    const date = new Date(Date.UTC(2014, 0, 31));

    assert.equal(plainValue("x"), "x");
    assert.equal(plainValue(3), 3);
    assert.equal(plainValue(true), true);
    assert.equal(plainValue(date), date);
    assert.equal(plainValue(null), null);
  });

  test("joins rich text into one string", () => {
    assert.equal(
      plainValue({ richText: [{ text: "Aline " }, { text: "Uwase" }] }),
      "Aline Uwase",
    );
  });

  test("reads a formula as its last result, never evaluating it", () => {
    assert.equal(plainValue({ formula: "1+1", result: 2 } as ExcelJS.CellValue), 2);
    assert.equal(plainValue({ formula: "A1" } as ExcelJS.CellValue), null);
  });

  test("reads a hyperlink as its text", () => {
    assert.equal(
      plainValue({ text: "aline@example.rw", hyperlink: "mailto:aline@example.rw" }),
      "aline@example.rw",
    );
  });

  test("an error cell carries no data", () => {
    assert.equal(plainValue({ error: "#N/A" } as ExcelJS.CellValue), null);
  });
});

describe("isBlank, normaliseHeader and cellText", () => {
  test("whitespace and null are blank; zero and false are not", () => {
    assert.equal(isBlank(null), true);
    assert.equal(isBlank("  "), true);
    assert.equal(isBlank(0), false);
    assert.equal(isBlank(false), false);
  });

  test("headers are compared as letters and digits only", () => {
    assert.equal(normaliseHeader("Date of birth *"), "dateofbirth");
    assert.equal(normaliseHeader("Guardian's Phone"), "guardiansphone");
    assert.equal(normaliseHeader(42), "");
  });

  test("text is trimmed, and a blank cell is undefined", () => {
    assert.equal(cellText("  Aline "), "Aline");
    assert.equal(cellText("   "), undefined);
    assert.equal(cellText(null), undefined);
  });

  test("a phone number typed into a number cell is kept as digits", () => {
    assert.equal(cellText(788123456), "788123456");
  });

  test("a date cell becomes YYYY-MM-DD", () => {
    assert.equal(cellText(new Date(Date.UTC(2014, 0, 31))), "2014-01-31");
  });
});

describe("cellDate", () => {
  const value = (cell: Parameters<typeof cellDate>[0]) => {
    const reading = cellDate(cell);
    return reading.ok ? reading.value : "refused";
  };

  test("a blank cell is no date, not an error", () => {
    assert.equal(value(null), undefined);
    assert.equal(value("  "), undefined);
  });

  test("reads ISO text", () => {
    assert.equal(value("2014-01-31"), "2014-01-31");
    assert.equal(value("2014-1-5"), "2014-01-05");
  });

  test("reads day-first text, as dates are written in Rwanda", () => {
    assert.equal(value("31/01/2014"), "2014-01-31");
    assert.equal(value("31-01-2014"), "2014-01-31");
    assert.equal(value("31.01.2014"), "2014-01-31");
  });

  test("never guesses month-first: 03/04/2014 is 3 April", () => {
    assert.equal(value("03/04/2014"), "2014-04-03");
  });

  test("refuses an impossible date rather than rolling it over", () => {
    assert.equal(value("31/02/2014"), "refused");
    assert.equal(value("2014-13-01"), "refused");
  });

  test("refuses text that is not a date", () => {
    assert.equal(value("Jan 5 2014"), "refused");
    assert.equal(value("yesterday"), "refused");
  });

  test("reads a bare Excel serial number", () => {
    assert.equal(value(41640), "2014-01-01");
    assert.equal(value(0), "refused");
  });

  test("a date cell just before midnight UTC is read as the next day", () => {
    // A serial's float error can land on 23:59:59.999 of the day before.
    assert.equal(value(new Date(Date.UTC(2014, 0, 30, 23, 59, 59, 999))), "2014-01-31");
  });

  test("an invalid Date is refused", () => {
    assert.equal(value(new Date(Number.NaN)), "refused");
  });
});
