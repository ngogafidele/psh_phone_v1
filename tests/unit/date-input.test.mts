import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  isoToTypedDate,
  joinDateTime,
  shapeTypedDate,
  shapeTypedTime,
  splitDateTime,
  typedDateToIso,
  typedTimeToHhmm,
} from "../../lib/date-input.ts";

describe("typedDateToIso", () => {
  test("reads day first", () => {
    assert.equal(typedDateToIso("12/03/2010"), "2010-03-12");
  });

  test("accepts a one-digit day and month", () => {
    assert.equal(typedDateToIso("1/3/2010"), "2010-03-01");
  });

  test("ignores surrounding spaces", () => {
    assert.equal(typedDateToIso(" 12/03/2010 "), "2010-03-12");
  });

  test("refuses a day that does not exist", () => {
    assert.equal(typedDateToIso("31/02/2010"), null);
    assert.equal(typedDateToIso("00/01/2010"), null);
    assert.equal(typedDateToIso("12/13/2010"), null);
  });

  test("accepts 29 February only in a leap year", () => {
    assert.equal(typedDateToIso("29/02/2012"), "2012-02-29");
    assert.equal(typedDateToIso("29/02/2011"), null);
  });

  test("refuses unfinished or other shapes", () => {
    for (const value of ["", "12/03", "12/03/10", "2010-03-12", "12-03-2010"]) {
      assert.equal(typedDateToIso(value), null, value);
    }
  });
});

describe("isoToTypedDate", () => {
  test("turns a stored date round", () => {
    assert.equal(isoToTypedDate("2010-03-12"), "12/03/2010");
  });

  test("gives nothing for an empty or odd value", () => {
    assert.equal(isoToTypedDate(""), "");
    assert.equal(isoToTypedDate("12/03/2010"), "");
  });

  test("round-trips with typedDateToIso", () => {
    assert.equal(typedDateToIso(isoToTypedDate("1998-11-05")), "1998-11-05");
  });
});

describe("shapeTypedDate", () => {
  test("adds slashes to digits as they are typed, key by key", () => {
    // What the field shows after each key, fed back in as the next "previous".
    const shown: string[] = [];
    let field = "";

    for (const key of "12032010") {
      field = shapeTypedDate(field + key, field);
      shown.push(field);
    }

    assert.deepEqual(shown, [
      "1",
      "12",
      "12/0",
      "12/03",
      "12/03/2",
      "12/03/20",
      "12/03/201",
      "12/03/2010",
    ]);
  });

  test("keeps typing after an inserted slash", () => {
    assert.equal(shapeTypedDate("12/032", "12/03"), "12/03/2");
  });

  test("stops at eight digits", () => {
    assert.equal(shapeTypedDate("120320101", ""), "12/03/2010");
  });

  test("treats dots, dashes and spaces as slashes", () => {
    assert.equal(shapeTypedDate("12.03.2010", ""), "12/03/2010");
    assert.equal(shapeTypedDate("12 03 2010", ""), "12/03/2010");
  });

  test("keeps slashes the person typed themselves", () => {
    assert.equal(shapeTypedDate("1/3/2010", "1/3/201"), "1/3/2010");
  });

  test("drops letters", () => {
    assert.equal(shapeTypedDate("12a", "12"), "12");
  });

  test("turns a pasted stored date round", () => {
    assert.equal(shapeTypedDate("2010-03-12", ""), "12/03/2010");
  });

  test("leaves deleting alone, so a slash can be backspaced", () => {
    assert.equal(shapeTypedDate("12/03", "12/03/"), "12/03");
    assert.equal(shapeTypedDate("12/0", "12/03"), "12/0");
  });
});

test("typed times are 24-hour HH:MM", () => {
  assert.equal(typedTimeToHhmm("08:30"), "08:30");
  assert.equal(typedTimeToHhmm("8:30"), "08:30");
  assert.equal(typedTimeToHhmm("23:59"), "23:59");
  assert.equal(typedTimeToHhmm("24:00"), null);
  assert.equal(typedTimeToHhmm("12:60"), null);
  assert.equal(typedTimeToHhmm("830"), null);
});

test("a time takes its colon as it is typed", () => {
  assert.equal(shapeTypedTime("0830", "083"), "08:30");
  assert.equal(shapeTypedTime("8.30", "8.3"), "8:30");
  assert.equal(shapeTypedTime("8h30", "8h3"), "8:30");
  assert.equal(shapeTypedTime("08:3", "08:30"), "08:3");
  assert.equal(shapeTypedTime("08:305", "08:30"), "08:30");
});

test("a datetime-local value splits and joins without change", () => {
  assert.deepEqual(splitDateTime("2026-11-26T08:30"), { typedDate: "26/11/2026", typedTime: "08:30" });
  assert.equal(joinDateTime("26/11/2026", "08:30"), "2026-11-26T08:30");
  assert.equal(joinDateTime("26/11/2026", "8:30"), "2026-11-26T08:30");
  assert.equal(joinDateTime("31/02/2026", "08:30"), null);
  assert.equal(joinDateTime("26/11/2026", ""), null);
});
