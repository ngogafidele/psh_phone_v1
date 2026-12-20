import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { termResult, type SubjectResult } from "../../lib/marks.ts";
import {
  buildReportCards,
  cleanNote,
  decisionWording,
  deliberationWarning,
  nextLevel,
  NOTE_MAX_LENGTH,
  type TermResults,
} from "../../lib/report-cards.ts";
import { saveReportNotesSchema } from "../../lib/schemas/report-notes.ts";

const maths = { id: "maths", name: "Mathematics", maxMarks: 100, catPercent: 50 };
const french = { id: "french", name: "French", maxMarks: 60, catPercent: 50 };

const result = (cat: number | null, exam: number | null): SubjectResult => ({
  cat,
  exam,
  total: cat !== null && exam !== null ? cat + exam : null,
  missing: cat !== null && exam !== null ? 0 : 1,
});

/** A term with each student's (cat, exam) per subject; positions as given. */
function term(
  id: string,
  subjects: (typeof maths)[],
  students: Record<string, Record<string, SubjectResult | null>>,
  positions: Record<string, number | null>,
  conduct: Record<string, number> | null = null,
): TermResults {
  return {
    term: { id, name: id.replace("t", "Term ") },
    subjects,
    rows: Object.entries(students).map(([studentId, results]) => ({
      studentId,
      results,
      term: termResult(subjects.map((subject) => ({ maxMarks: subject.maxMarks, total: results[subject.id]?.total ?? null }))),
      position: positions[studentId] ?? null,
    })),
    conduct: conduct ? new Map(Object.entries(conduct)) : null,
  };
}

describe("term cards", () => {
  const t1 = term(
    "t1",
    [maths, french],
    {
      aline: { maths: result(41, 38), french: result(21, 18) },
      bosco: { maths: result(30, 30), french: result(20, 20) },
      cyusa: { maths: result(25, null), french: result(10, 10) },
    },
    { aline: 1, bosco: 2 },
    { aline: 36, bosco: 40, cyusa: 31 },
  );

  test("gives each subject's marks, the term's figures and the class size", () => {
    const [card] = buildReportCards({ kind: "term", terms: [t1], students: ["aline"], showConduct: true });

    assert.equal(card.kind, "term");
    assert.deepEqual(card.subjects.map((subject) => subject.name), ["Mathematics", "French"]);
    assert.deepEqual(card.subjects[0].max, { cat: 50, exam: 50, total: 100 });
    assert.deepEqual(card.subjects[0].terms, [{ cat: 41, exam: 38, total: 79 }]);
    assert.equal(card.subjects[0].annual, null);
    assert.equal(card.maxPerTerm, 160);
    assert.deepEqual(card.termSummaries, [
      { total: 118, possible: 160, percentage: 73.8, position: 1, classSize: 3, conduct: 36 },
    ]);
    assert.equal(card.annual, null);
    assert.equal(card.provisional, false);
  });

  test("is provisional, with no total or position, while a mark is missing", () => {
    const [card] = buildReportCards({ kind: "term", terms: [t1], students: ["cyusa"], showConduct: true });

    assert.equal(card.provisional, true);
    assert.deepEqual(card.subjects[0].terms, [{ cat: 25, exam: null, total: null }]);
    assert.equal(card.termSummaries[0].total, null);
    assert.equal(card.termSummaries[0].position, null);
    assert.equal(card.termSummaries[0].conduct, 31);
  });

  test("leaves conduct out when the term shows none", () => {
    const withoutConduct = { ...t1, conduct: null };
    const [card] = buildReportCards({ kind: "term", terms: [withoutConduct], students: ["aline"], showConduct: false });

    assert.equal(card.showConduct, false);
    assert.equal(card.termSummaries[0].conduct, null);
  });

  test("gives the cards in the order asked for", () => {
    const cards = buildReportCards({ kind: "term", terms: [t1], students: ["cyusa", "aline"], showConduct: true });
    assert.deepEqual(cards.map((card) => card.studentId), ["cyusa", "aline"]);
  });

  test("a later term's card carries the earlier terms, and nothing after it", () => {
    const t2 = term(
      "t2",
      [maths, french],
      { aline: { maths: result(45, 40), french: result(25, 20) }, cyusa: { maths: result(30, 30), french: null } },
      { aline: 1 },
    );
    const [aline, cyusa] = buildReportCards({
      kind: "term",
      terms: [t1, t2],
      students: ["aline", "cyusa"],
      showConduct: false,
    });

    assert.deepEqual(aline.terms.map((t) => t.name), ["Term 1", "Term 2"]);
    assert.deepEqual(aline.subjects[0].terms, [
      { cat: 41, exam: 38, total: 79 },
      { cat: 45, exam: 40, total: 85 },
    ]);
    assert.deepEqual(aline.termSummaries.map((s) => s.total), [118, 130]);
    assert.equal(aline.annual, null);
    assert.equal(aline.provisional, false);

    // Provisional follows the card's own term (Term 2), whatever Term 1 was.
    assert.equal(cyusa.termSummaries[0].total, null);
    assert.equal(cyusa.provisional, true);
  });

  test("a term card never carries the year's figures (no Annual block is printed)", () => {
    const t2 = term("t2", [maths, french], { aline: { maths: result(45, 40), french: result(25, 20) } }, { aline: 1 });
    const [card] = buildReportCards({ kind: "term", terms: [t1, t2], students: ["aline"], showConduct: false });
    assert.equal(card.annual, null);
    assert.equal(card.subjects[0].annual, null);
  });
});

describe("annual cards", () => {
  const year = [
    term("t1", [maths, french], {
      aline: { maths: result(41, 38), french: result(21, 18) },
      bosco: { maths: result(45, 45), french: result(25, 25) },
    }, { bosco: 1, aline: 2 }, { aline: 36, bosco: 40 }),
    term("t2", [maths, french], {
      aline: { maths: result(44, 40), french: result(22, 20) },
      bosco: { maths: result(30, 30), french: result(20, 20) },
    }, { aline: 1, bosco: 2 }, { aline: 38, bosco: 40 }),
    term("t3", [maths, french], {
      aline: { maths: result(45, 43), french: result(24, 21) },
      bosco: { maths: result(30, 30), french: result(20, 20) },
    }, { aline: 1, bosco: 2 }, { aline: 39, bosco: 40 }),
  ];

  test("adds up each subject over the terms against the sum of their maximums", () => {
    const [card] = buildReportCards({ kind: "annual", terms: year, students: ["aline"], showConduct: true });

    assert.deepEqual(card.subjects[0].annual, { max: 300, total: 251, percentage: 83.7 });
    assert.deepEqual(card.subjects[1].annual, { max: 180, total: 126, percentage: 70 });
    assert.equal(card.subjects[0].terms.length, 3);
  });

  test("gives the year's total, percentage, position and conduct", () => {
    const [card] = buildReportCards({ kind: "annual", terms: year, students: ["aline"], showConduct: true });

    // Aline 377 of 480 (78.5%); Bosco 140 + 100 + 100 = 340 (70.8%).
    assert.deepEqual(card.annual, {
      total: 377,
      possible: 480,
      percentage: 78.5,
      position: 1,
      classSize: 2,
      conduct: { total: 113, possible: 120, percentage: 94.2 },
    });
    assert.equal(card.provisional, false);
  });

  test("places a student across the whole class, not just the cards asked for", () => {
    const [card] = buildReportCards({ kind: "annual", terms: year, students: ["bosco"], showConduct: true });
    assert.equal(card.annual!.position, 2);
  });

  test("a term the student was not in leaves the year provisional and unplaced", () => {
    const late = year.map((entry, index) =>
      index === 0
        ? entry
        : {
            ...entry,
            rows: [
              ...entry.rows,
              {
                studentId: "cyusa",
                results: { maths: result(40, 40), french: result(25, 25) },
                term: termResult([{ maxMarks: 100, total: 80 }, { maxMarks: 60, total: 50 }]),
                position: 1,
              },
            ],
          },
    );
    const [card] = buildReportCards({ kind: "annual", terms: late, students: ["cyusa"], showConduct: true });

    assert.equal(card.termSummaries[0].total, null);
    assert.equal(card.termSummaries[0].conduct, null);
    assert.equal(card.annual!.total, null);
    assert.equal(card.annual!.position, null);
    assert.equal(card.annual!.conduct!.total, null);
    assert.equal(card.annual!.classSize, 3);
    assert.equal(card.provisional, true);
  });

  test("no conduct figures when the school does not use Discipline", () => {
    const [card] = buildReportCards({
      kind: "annual",
      terms: year.map((entry) => ({ ...entry, conduct: null })),
      students: ["aline"],
      showConduct: false,
    });
    assert.equal(card.annual!.conduct, null);
  });

  test("a maximum changed between terms is not given per term; the annual one still adds up", () => {
    const changed = [
      year[0],
      year[1],
      { ...year[2], subjects: [{ ...maths, maxMarks: 80 }, french] },
    ];
    const [card] = buildReportCards({ kind: "annual", terms: changed, students: ["aline"], showConduct: true });

    assert.equal(card.subjects[0].max, null);
    assert.deepEqual(card.subjects[1].max, { cat: 30, exam: 30, total: 60 });
    assert.equal(card.maxPerTerm, null);
    assert.equal(card.subjects[0].annual!.max, 280);
  });

  test("a subject taken only in some terms counts only those", () => {
    const art = { id: "art", name: "Creative Arts", maxMarks: 40, catPercent: 50 };
    const withArt = [
      year[0],
      year[1],
      term("t3", [maths, french, art], {
        aline: { maths: result(45, 43), french: result(24, 21), art: result(18, 18) },
      }, { aline: 1 }),
    ];
    const [card] = buildReportCards({ kind: "annual", terms: withArt, students: ["aline"], showConduct: false });
    const artRow = card.subjects.find((subject) => subject.id === "art")!;

    assert.deepEqual(artRow.terms, [null, null, { cat: 18, exam: 18, total: 36 }]);
    assert.deepEqual(artRow.annual, { max: 40, total: 36, percentage: 90 });
  });
});

describe("report card notes", () => {
  test("a note is kept as one trimmed paragraph, and blank is nothing", () => {
    assert.equal(cleanNote("  A good start.\n Keep   reading. "), "A good start. Keep reading.");
    assert.equal(cleanNote("   \n "), null);
    assert.equal(cleanNote(""), null);
    assert.equal(cleanNote(undefined), null);
    assert.equal(NOTE_MAX_LENGTH, 160);
  });

  test("the next level, within each kind", () => {
    assert.equal(nextLevel("Primary 5"), "Primary 6");
    assert.equal(nextLevel("Senior 3"), "Senior 4");
    assert.equal(nextLevel("Nursery 2"), "Nursery 3");
    assert.equal(nextLevel("Level 4"), "Level 5");
    assert.equal(nextLevel("Primary 6"), null);
    assert.equal(nextLevel("Senior 6"), null);
    assert.equal(nextLevel("Level 5"), null);
    assert.equal(nextLevel("Form Two"), null);
  });

  test("the decision as the card prints it", () => {
    assert.deepEqual(decisionWording("PROMOTED", "Primary 5"), { headline: "PROMOTED", detail: "to Primary 6" });
    assert.deepEqual(decisionWording("PROMOTED", "Senior 6"), { headline: "PROMOTED", detail: null });
    assert.deepEqual(decisionWording("NOT_PROMOTED", "Primary 5"), { headline: "NOT PROMOTED", detail: "Repeats Primary 5" });
  });

  test("the save schema takes only what changed, and an empty value to clear", () => {
    const ok = saveReportNotesSchema.safeParse({
      classId: "c",
      period: "annual",
      rows: [{ studentId: "s", decision: "" }, { studentId: "t", headTeacherComment: "Well done." }],
    });
    assert.equal(ok.success, true);

    assert.equal(saveReportNotesSchema.safeParse({ classId: "c", period: "t1", rows: [] }).success, false);
    assert.equal(
      saveReportNotesSchema.safeParse({ classId: "c", period: "t1", rows: [{ studentId: "s", decision: "MAYBE" }] }).success,
      false,
    );
  });
});

describe("deliberationWarning", () => {
  test("a promotion with Not Yet Competent modules is warned", () => {
    assert.equal(
      deliberationWarning("PROMOTED_FIRST_SITTING", 2),
      "2 modules are Not Yet Competent: not a promotion at first sitting.",
    );
    assert.equal(
      deliberationWarning("PROMOTED_AFTER_REASSESSMENT", 1),
      "1 module is still Not Yet Competent after re-assessment.",
    );
  });

  test("no warning with every module Competent, or for a deliberation that fits", () => {
    assert.equal(deliberationWarning("PROMOTED_FIRST_SITTING", 0), null);
    assert.equal(deliberationWarning("REASSESSMENT_REQUIRED", 3), null);
    assert.equal(deliberationWarning("ADVISED_TO_REPEAT", 3), null);
    assert.equal(deliberationWarning("DISMISSED", 3), null);
    assert.equal(deliberationWarning(null, 3), null);
  });
});
