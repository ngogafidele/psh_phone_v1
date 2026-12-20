// Pure: no Prisma, no "@/" imports, so the unit tests can load it under plain
// node. The relative import keeps that true.
import {
  positions,
  roundMark,
  sheetShares,
  type StudentTermResult,
  type SubjectResult,
} from "./marks.ts";

/**
 * Student report cards (Studies, 2026-11-04), following the sample card in
 * `documents/Sample-Report-Card.pdf`.
 *
 * A card is either one term's or the year's ("annual"). A term's card shows
 * that term and the ones before it (2026-11-09: the terms after it and the
 * Annual block are no longer printed blank, so a portrait page has room); the
 * year's last term is the annual card, with everything. Both are worked out
 * here from each term's class results, exactly as the Results page works them
 * out (`getClassResults`), so a card can never disagree with the page:
 *
 * - each term: the CAT part, exam part and total in every subject, the term
 *   total, percentage and position, and the conduct score (Discipline, out of
 *   40) when the school uses Discipline;
 * - the year: each subject's terms added up against the sum of their
 *   maximums, the year's total and percentage, the position by that
 *   percentage, and conduct added up over the terms.
 *
 * Nothing is stored. A figure that cannot be given yet (a mark missing, a term
 * the student was not in the class) is null and prints as a dash, and the
 * card is then "provisional": it says so rather than pretending to be final.
 *
 * The remarks, the head teacher's comment and the end-of-year decision are
 * left for the school to write by hand (decided 2026-11-04): the app records
 * none of them yet.
 */

/** One term's results for the whole class, as `getClassResults` gives them. */
export type TermResults = {
  term: { id: string; name: string };
  subjects: { id: string; name: string; maxMarks: number; catPercent: number }[];
  rows: {
    studentId: string;
    results: Record<string, SubjectResult | null>;
    term: StudentTermResult;
    position: number | null;
  }[];
  /**
   * Each student's conduct score for the term, or null when it is not shown
   * for this term (the school does not use Discipline, or the term has not
   * begun, so a full 40 would mean nothing yet).
   */
  conduct: ReadonlyMap<string, number> | null;
};

/** A subject's marks in one term; null when the student had no result in it. */
export type CardCell = { cat: number | null; exam: number | null; total: number | null };

export type CardSubject = {
  id: string;
  name: string;
  /**
   * What the CAT, exam and total are out of in one term. Null when that
   * changed between the terms on the card: the annual maximum still adds up
   * each term's own.
   */
  max: { cat: number; exam: number; total: number } | null;
  /** One entry per term on the card; null when the subject was not taken then. */
  terms: (CardCell | null)[];
  /** The year's figures for the subject: annual cards only. */
  annual: { max: number; total: number | null; percentage: number | null } | null;
};

export type CardTermSummary = {
  /** Null unless the student was in the class that term. */
  total: number | null;
  possible: number;
  percentage: number | null;
  position: number | null;
  /** Students on the class's roster that term. */
  classSize: number;
  /** Null when conduct is not shown for the term. */
  conduct: number | null;
};

export type ReportCard = {
  studentId: string;
  kind: "term" | "annual";
  /** The terms with figures, in order; on a term card the last is the card's own. */
  terms: { id: string; name: string }[];
  subjects: CardSubject[];
  /** The "Max per term" total row; null when it changed between terms. */
  maxPerTerm: number | null;
  termSummaries: CardTermSummary[];
  annual: {
    total: number | null;
    possible: number;
    percentage: number | null;
    position: number | null;
    classSize: number;
    /** Null when the school does not use Discipline. */
    conduct: { total: number | null; possible: number; percentage: number | null } | null;
  } | null;
  /** Whether the conduct row is printed at all. */
  showConduct: boolean;
  /** Some figure on the card could not be worked out yet. */
  provisional: boolean;
};

/** The conduct score a term starts with; see DISCIPLINE_STARTING_POINTS. */
export const CONDUCT_OUT_OF = 40;

// ---------------------------------------------------------------------------
// What a card says in words (stage 2, 2026-11-04). Each is typed in the app or
// left out; a card prints what was typed and keeps a ruled space to write
// whatever was not.

/** The longest remark or comment: about two printed lines. A database CHECK too. */
export const NOTE_MAX_LENGTH = 160;

export type DecisionName = "PROMOTED" | "NOT_PROMOTED";

/**
 * A TVET level's year decision, the deliberation RTB's report prints (TVET
 * Studies stage 2, 2026-12-09), chosen in place of Promoted / Not promoted.
 */
export type DeliberationName =
  | "PROMOTED_FIRST_SITTING"
  | "REASSESSMENT_REQUIRED"
  | "ADVISED_TO_REPEAT"
  | "DISMISSED"
  | "PROMOTED_AFTER_REASSESSMENT";

export const DELIBERATION_LABELS: Record<DeliberationName, string> = {
  PROMOTED_FIRST_SITTING: "Promoted at first sitting",
  REASSESSMENT_REQUIRED: "Re-assessment required",
  ADVISED_TO_REPEAT: "Advised to repeat",
  DISMISSED: "Dismissed",
  PROMOTED_AFTER_REASSESSMENT: "Promoted after re-assessment",
};

export const DELIBERATIONS = Object.keys(DELIBERATION_LABELS) as DeliberationName[];

/**
 * Why a deliberation does not fit a learner's year, or null (the school,
 * 2026-12-16): a promotion while modules are still Not Yet Competent. Only a
 * warning: the deliberation is the head teacher's, and can still be saved.
 * The other three (re-assessment required, advised to repeat, dismissed) fit
 * any count. `module` is the school's word for a subject ("module").
 */
export function deliberationWarning(
  deliberation: string | null,
  notYetCompetent: number,
  module = "module",
): string | null {
  if (notYetCompetent <= 0) return null;
  const count = `${notYetCompetent} ${notYetCompetent === 1 ? module : `${module}s`} ${notYetCompetent === 1 ? "is" : "are"}`;
  if (deliberation === "PROMOTED_FIRST_SITTING") {
    return `${count} Not Yet Competent: not a promotion at first sitting.`;
  }
  if (deliberation === "PROMOTED_AFTER_REASSESSMENT") {
    return `${count} still Not Yet Competent after re-assessment.`;
  }
  return null;
}

export type CardNotes = {
  /** One per term on the card, in its order. */
  terms: { classTeacherRemark: string | null; headTeacherComment: string | null }[];
  /** Annual cards only. A TVET level's note has a deliberation, never a decision. */
  year: {
    decision: DecisionName | null;
    deliberation: DeliberationName | null;
    headTeacherComment: string | null;
  } | null;
};

/**
 * A typed note as stored: one paragraph (line breaks and runs of spaces become
 * one space, as the card prints it), trimmed, and blank as null.
 */
export function cleanNote(text: string | null | undefined): string | null {
  const trimmed = (text ?? "").replace(/\s+/g, " ").trim();
  return trimmed === "" ? null : trimmed;
}

/** The highest level of each kind the app knows (`lib/academic-levels.ts`). */
const LAST_LEVEL: Record<string, number> = { Nursery: 3, Primary: 6, Senior: 6, Level: 5 };

/** "Primary 5" -> "Primary 6"; null after the last level of its kind, or for a name it cannot read. */
export function nextLevel(level: string): string | null {
  const match = /^(Nursery|Primary|Senior|Level) (\d+)$/.exec(level.trim());
  if (!match) return null;
  const number = Number(match[2]);
  return number < LAST_LEVEL[match[1]] ? `${match[1]} ${number + 1}` : null;
}

/** The decision as the card prints it: "PROMOTED to Primary 6", "NOT PROMOTED". */
export function decisionWording(decision: DecisionName, level: string): { headline: string; detail: string | null } {
  if (decision === "NOT_PROMOTED") {
    return { headline: "NOT PROMOTED", detail: `Repeats ${level}` };
  }
  const next = nextLevel(level);
  return { headline: "PROMOTED", detail: next ? `to ${next}` : null };
}

export const DECISION_LABELS: Record<DecisionName, string> = {
  PROMOTED: "Promoted",
  NOT_PROMOTED: "Not promoted",
};

const percentage = (part: number, whole: number) => (whole > 0 ? roundMark((part / whole) * 100) : null);

function sameWeights(entries: { maxMarks: number; catPercent: number }[]) {
  return entries.every(
    (entry) => entry.maxMarks === entries[0].maxMarks && entry.catPercent === entries[0].catPercent,
  );
}

/**
 * The cards for the given students. Term cards take the year's terms up to
 * and including the card's own (the last), in order; all the year's terms,
 * in order, make annual cards.
 * `students` is who gets a card, in the order wanted; positions are still
 * taken across each whole term's class.
 */
export function buildReportCards(options: {
  kind: "term" | "annual";
  terms: TermResults[];
  students: string[];
  /** Whether the school uses Discipline: the conduct row is printed at all. */
  showConduct: boolean;
}): ReportCard[] {
  const { kind, terms, showConduct } = options;
  // The year's figures: annual cards only; the year's last term is
  // downloaded as the annual card.
  const withAnnual = kind === "annual";

  // Every subject taken in any of the terms, in the order first met (each
  // term lists its subjects by name).
  const subjects = new Map<string, string>();
  for (const term of terms) {
    for (const subject of term.subjects) {
      if (!subjects.has(subject.id)) subjects.set(subject.id, subject.name);
    }
  }

  const rowsByTerm = terms.map(
    (term) => new Map(term.rows.map((row) => [row.studentId, row] as const)),
  );

  // "Max per term" for each subject, and for the card: only when the same in
  // every term the subject was taken.
  const subjectMax = new Map<string, CardSubject["max"]>();
  for (const id of subjects.keys()) {
    const weights = terms.flatMap((term) => term.subjects.filter((subject) => subject.id === id));
    if (sameWeights(weights)) {
      const shares = sheetShares(weights[0]);
      subjectMax.set(id, {
        cat: roundMark(shares.cat),
        exam: roundMark(shares.exam),
        total: weights[0].maxMarks,
      });
    } else {
      subjectMax.set(id, null);
    }
  }

  const termPossibles = terms.map((term) => term.subjects.reduce((sum, subject) => sum + subject.maxMarks, 0));
  const maxPerTerm = termPossibles.every((possible) => possible === termPossibles[0])
    ? (termPossibles[0] ?? 0)
    : null;

  // The year, for every student on any term's roster, so the annual position
  // is taken across the whole class rather than just the cards asked for.
  const annualTotals = new Map<string, { total: number | null; possible: number }>();
  if (withAnnual) {
    const everyone = new Set(terms.flatMap((term) => term.rows.map((row) => row.studentId)));
    const possible = termPossibles.reduce((sum, value) => sum + value, 0);

    for (const studentId of everyone) {
      const termTotals = rowsByTerm.map((rows) => rows.get(studentId)?.term.total ?? null);
      const complete = termTotals.every((total) => total !== null);
      annualTotals.set(studentId, {
        total: complete ? roundMark(termTotals.reduce((sum: number, total) => sum + total!, 0)) : null,
        possible,
      });
    }
  }

  const annualPositions = positions(
    [...annualTotals].map(([key, value]) => ({
      key,
      percentage: value.total === null ? null : percentage(value.total, value.possible),
    })),
  );

  return options.students.map((studentId): ReportCard => {
    const studentRows = rowsByTerm.map((rows) => rows.get(studentId) ?? null);

    const cardSubjects: CardSubject[] = [...subjects].map(([id, name]) => {
      const cells = terms.map((term, index): CardCell | null => {
        if (!term.subjects.some((subject) => subject.id === id)) return null;
        const result = studentRows[index]?.results[id] ?? null;
        return {
          cat: result?.cat ?? null,
          exam: result?.exam ?? null,
          total: result?.total ?? null,
        };
      });

      let annual: CardSubject["annual"] = null;
      if (withAnnual) {
        const taken = terms
          .map((term, index) => ({ subject: term.subjects.find((subject) => subject.id === id), cell: cells[index] }))
          .filter((entry) => entry.subject !== undefined);
        const max = taken.reduce((sum, entry) => sum + entry.subject!.maxMarks, 0);
        const complete = taken.every((entry) => entry.cell?.total != null);
        const total = complete ? roundMark(taken.reduce((sum, entry) => sum + entry.cell!.total!, 0)) : null;
        annual = { max, total, percentage: total === null ? null : percentage(total, max) };
      }

      return { id, name, max: subjectMax.get(id) ?? null, terms: cells, annual };
    });

    const termSummaries = terms.map((term, index): CardTermSummary => {
      const row = studentRows[index];
      return {
        total: row?.term.total ?? null,
        possible: termPossibles[index],
        percentage: row?.term.percentage ?? null,
        position: row?.position ?? null,
        classSize: term.rows.length,
        conduct: row && term.conduct ? (term.conduct.get(studentId) ?? null) : null,
      };
    });

    let annual: ReportCard["annual"] = null;
    if (withAnnual) {
      const year = annualTotals.get(studentId) ?? { total: null, possible: termPossibles.reduce((a, b) => a + b, 0) };
      const conducts = termSummaries.map((summary) => summary.conduct);
      const conductTotal = conducts.every((value) => value !== null)
        ? conducts.reduce((sum: number, value) => sum + value!, 0)
        : null;
      const conductPossible = CONDUCT_OUT_OF * terms.length;

      annual = {
        total: year.total,
        possible: year.possible,
        percentage: year.total === null ? null : percentage(year.total, year.possible),
        position: annualPositions.get(studentId) ?? null,
        classSize: annualTotals.size,
        conduct: showConduct
          ? {
              total: conductTotal,
              possible: conductPossible,
              percentage: conductTotal === null ? null : percentage(conductTotal, conductPossible),
            }
          : null,
      };
    }

    // A term card is provisional while its own term's total is missing; the
    // earlier terms beside it are as they were.
    const provisional =
      kind === "annual" ? annual!.total === null : termSummaries[termSummaries.length - 1]?.total == null;

    return {
      studentId,
      kind,
      terms: terms.map((term) => term.term),
      subjects: cardSubjects,
      maxPerTerm,
      termSummaries,
      annual,
      showConduct,
      provisional,
    };
  });
}
