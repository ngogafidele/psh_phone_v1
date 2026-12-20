import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  academicYearBounds,
  academicYearName,
  academicYearStartYearFor,
  nextAcademicYear,
  recordsOutsideProblem,
  termContaining,
  termDatesProblem,
  termMove,
  termsFor,
} from "../../lib/academic-year.ts";

const utc = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day));

const DAY_MS = 86_400_000;

describe("academicYearStartYearFor", () => {
  test("September opens a new academic year", () => {
    assert.equal(academicYearStartYearFor(utc(2026, 9, 1)), 2026);
  });

  test("31 August still belongs to the year that began the previous September", () => {
    assert.equal(academicYearStartYearFor(utc(2026, 8, 31)), 2025);
  });

  test("January belongs to the year that began the previous September", () => {
    assert.equal(academicYearStartYearFor(utc(2027, 1, 15)), 2026);
  });

  test("the boundary is read in UTC, not local time", () => {
    assert.equal(
      academicYearStartYearFor(new Date("2026-08-31T23:30:00.000Z")),
      2025,
    );
  });
});

describe("academicYearName and academicYearBounds", () => {
  test("a year is named across the two calendar years it spans", () => {
    assert.equal(academicYearName(2026), "2026-2027");
  });

  test("runs 1 September to 31 August", () => {
    const bounds = academicYearBounds(2026);

    assert.equal(bounds.name, "2026-2027");
    assert.deepEqual(bounds.startDate, utc(2026, 9, 1));
    assert.deepEqual(bounds.endDate, utc(2027, 8, 31));
  });
});

describe("termsFor", () => {
  const terms = termsFor(2026);
  const bounds = academicYearBounds(2026);

  test("three terms, in sequence", () => {
    assert.deepEqual(
      terms.map((term) => [term.name, term.sequence]),
      [
        ["Term 1", 1],
        ["Term 2", 2],
        ["Term 3", 3],
      ],
    );
  });

  test("cover the academic year from its first day to its last", () => {
    assert.deepEqual(terms[0]!.startDate, bounds.startDate);
    assert.deepEqual(terms.at(-1)!.endDate, bounds.endDate);
  });

  // Discipline and staff attendance resolve a term from the incident date, so
  // a gap between terms would be a day nothing can be recorded against.
  test("are contiguous: each term starts the day after the previous one ends", () => {
    for (let i = 1; i < terms.length; i++) {
      assert.equal(
        terms[i]!.startDate.getTime() - terms[i - 1]!.endDate.getTime(),
        DAY_MS,
        `${terms[i - 1]!.name} → ${terms[i]!.name}`,
      );
    }
  });

  test("every day of the year falls in exactly one term", () => {
    for (
      let day = bounds.startDate.getTime();
      day <= bounds.endDate.getTime();
      day += DAY_MS
    ) {
      const date = new Date(day);
      const matches = terms.filter(
        (term) => date >= term.startDate && date <= term.endDate,
      );

      assert.equal(matches.length, 1, date.toISOString().slice(0, 10));
    }
  });
});

describe("termContaining", () => {
  const terms = termsFor(2026);

  test("finds the term on its first and last days", () => {
    assert.equal(termContaining(terms, utc(2026, 12, 31))?.sequence, 1);
    assert.equal(termContaining(terms, utc(2027, 1, 1))?.sequence, 2);
    assert.equal(termContaining(terms, utc(2027, 8, 31))?.sequence, 3);
  });

  test("returns null outside the year", () => {
    assert.equal(termContaining(terms, utc(2026, 8, 31)), null);
    assert.equal(termContaining(terms, utc(2027, 9, 1)), null);
  });
});

describe("nextAcademicYear (Settings, 2026-11-09)", () => {
  const y2026 = { id: "a", name: "2026-2027", startDate: utc(2026, 9, 1) };
  const y2027 = { id: "b", name: "2027-2028", startDate: utc(2027, 9, 1) };

  test("the year after the newest, with its three terms", () => {
    const plan = nextAcademicYear([y2026], "a", utc(2027, 3, 10));
    assert.ok(plan.ok);
    assert.equal(plan.year.name, "2027-2028");
    assert.deepEqual(plan.year.startDate, utc(2027, 9, 1));
    assert.deepEqual(
      plan.terms.map((term) => [term.name, term.startDate, term.endDate]),
      [
        ["Term 1", utc(2027, 9, 1), utc(2027, 12, 31)],
        ["Term 2", utc(2028, 1, 1), utc(2028, 4, 30)],
        ["Term 3", utc(2028, 5, 1), utc(2028, 8, 31)],
      ],
    );
  });

  test("counts from the newest year, whatever the order given", () => {
    const older = { id: "z", name: "2025-2026", startDate: utc(2025, 9, 1) };
    const plan = nextAcademicYear([older, y2026], "a", utc(2026, 10, 1));
    assert.ok(plan.ok);
    assert.equal(plan.year.name, "2027-2028");
  });

  test("refused while a later year is already waiting", () => {
    const plan = nextAcademicYear([y2026, y2027], "a", utc(2027, 3, 10));
    assert.equal(plan.ok, false);
    assert.match(!plan.ok ? plan.error : "", /2027-2028 is already set up/);
  });

  test("once the school has moved on, the year after that", () => {
    const plan = nextAcademicYear([y2026, y2027], "b", utc(2027, 10, 1));
    assert.ok(plan.ok);
    assert.equal(plan.year.name, "2028-2029");
  });

  test("a school with no year gets the one containing today", () => {
    const plan = nextAcademicYear([], null, utc(2027, 2, 1));
    assert.ok(plan.ok);
    assert.equal(plan.year.name, "2026-2027");
  });
});

describe("termMove", () => {
  const current = { id: "a", startDate: utc(2026, 9, 1) };

  test("within the year, on to a later one, or back to an earlier one", () => {
    assert.equal(termMove(current, current), "same-year");
    assert.equal(termMove(current, { id: "b", startDate: utc(2027, 9, 1) }), "later-year");
    assert.equal(termMove(current, { id: "z", startDate: utc(2025, 9, 1) }), "earlier-year");
  });

  test("with no current year, any term is a plain switch", () => {
    assert.equal(termMove(null, { id: "z", startDate: utc(2025, 9, 1) }), "same-year");
  });
});

describe("termDatesProblem (editable term dates, 2026-11-09)", () => {
  const year = { name: "2026-2027", startDate: utc(2026, 9, 1), endDate: utc(2027, 8, 31) };
  const terms = [
    { id: "t1", name: "Term 1", sequence: 1, startDate: utc(2026, 9, 1), endDate: utc(2026, 12, 31) },
    { id: "t2", name: "Term 2", sequence: 2, startDate: utc(2027, 1, 1), endDate: utc(2027, 4, 30) },
    { id: "t3", name: "Term 3", sequence: 3, startDate: utc(2027, 5, 1), endDate: utc(2027, 8, 31) },
  ];
  const check = (id: string, start: Date, end: Date) =>
    termDatesProblem(terms.find((term) => term.id === id)!, { startDate: start, endDate: end }, year, terms);

  test("allows holidays between terms", () => {
    assert.equal(check("t1", utc(2026, 9, 8), utc(2026, 12, 18)), null);
    assert.equal(check("t2", utc(2027, 1, 5), utc(2027, 4, 2)), null);
  });

  test("a one-day term is allowed; ending before starting is not", () => {
    assert.equal(check("t2", utc(2027, 2, 1), utc(2027, 2, 1)), null);
    assert.equal(check("t2", utc(2027, 2, 2), utc(2027, 2, 1)), "The end must be on or after the start.");
  });

  test("stays inside the academic year", () => {
    // en-GB writes September "Sep" or "Sept" depending on the ICU version.
    assert.match(check("t1", utc(2026, 8, 25), utc(2026, 12, 18)) ?? "", /^Term 1 must fall within 2026-2027 \(1 Sept? 2026 – 31 Aug 2027\)\.$/);
    assert.match(check("t3", utc(2027, 5, 1), utc(2027, 9, 5)) ?? "", /must fall within 2026-2027/);
  });

  test("keeps its place: after the term before, before the term after", () => {
    assert.equal(check("t2", utc(2026, 12, 31), utc(2027, 4, 2)), "Term 2 must start after Term 1 ends (31 Dec 2026).");
    assert.equal(check("t2", utc(2027, 1, 5), utc(2027, 5, 1)), "Term 2 must end before Term 3 starts (1 May 2027).");
  });

  test("touching the next term the day before is fine", () => {
    assert.equal(check("t1", utc(2026, 9, 1), utc(2026, 12, 31)), null);
  });
});

describe("recordsOutsideProblem", () => {
  const dates = { startDate: utc(2026, 9, 8), endDate: utc(2026, 12, 18) };

  test("nothing recorded, or everything inside: fine", () => {
    assert.equal(recordsOutsideProblem("Term 1", dates, null), null);
    assert.equal(recordsOutsideProblem("Term 1", dates, { first: utc(2026, 9, 8), last: utc(2026, 12, 18) }), null);
  });

  test("a record before the start or after the end refuses the dates", () => {
    assert.match(
      recordsOutsideProblem("Term 1", dates, { first: utc(2026, 9, 3), last: utc(2026, 12, 20) }) ?? "",
      /^Term 1 has discipline or attendance records from 3 Sept? 2026 to 20 Dec 2026\. Its dates must still cover them\.$/,
    );
    assert.match(recordsOutsideProblem("Term 1", dates, { first: utc(2026, 12, 20), last: utc(2026, 12, 20) }) ?? "", /records on 20 Dec 2026/);
  });
});
