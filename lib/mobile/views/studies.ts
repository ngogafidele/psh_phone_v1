import "server-only";

import {
  levelFromSlug,
  levelSlug,
  NURSERY_LEVELS,
  PRIMARY_LEVELS,
  SECONDARY_LEVELS,
  sectionsOf,
  TVET_LEVELS,
} from "@/lib/academic-levels";
import { canUseFeature } from "@/lib/authz";
import { SECTION_LABELS } from "@/lib/format";
import { SchoolCategory, SchoolSection } from "@/lib/generated/prisma/enums";
import {
  DEFAULT_CAT_PERCENT,
  nextTestTitle,
  roundMark,
  sheetGap,
  sheetShares,
  TVET_KIND_LABEL,
  tvetKindsFor,
  type SheetWeights,
} from "@/lib/marks";
import { sheetAnalysis, sheetPassLine } from "@/lib/marks-analysis";
import { ANNUAL_MARKSHEET, DETAIL_ON, marksOnly } from "@/lib/marksheet";
import type { SchoolView } from "@/lib/mobile/registry";
import { MODULE_KIND_LABEL, teacherLines } from "@/lib/modules";
import { getAcademicContext } from "@/lib/queries/academic";
import { listExpelledFromClass } from "@/lib/queries/discipline";
import {
  chooseTerm,
  findMarksClass,
  getClassResults,
  getMarkSheet,
  isTvetClass,
  listClassTerms,
  listSubjectProgress,
  marksAccess,
  mayEnter,
  newSheetScheme,
  subjectProgress,
  termRoster,
} from "@/lib/queries/marks";
import { getMarksheet } from "@/lib/queries/marksheet";
import { getClassReportCards } from "@/lib/queries/report-cards";
import { reportNotesAccess } from "@/lib/queries/report-notes";
import { termResultsAnalysis, yearResultsAnalysis } from "@/lib/queries/results-analysis";
import { canManageStudies } from "@/lib/queries/staff";
import { listClassesWithCounts } from "@/lib/queries/students";
import { listLevelSubjects, listLevelSummaries, listTeacherOptions, listTradeOptions, listTrades } from "@/lib/queries/studies";
import { getClassYear, getPassLines, getTvetReports, loadTerms } from "@/lib/queries/tvet";
import { DECISION_LABELS, DELIBERATION_LABELS, DELIBERATIONS } from "@/lib/report-cards";
import { rtbTradeIndex } from "@/lib/rtb-list";
import { levelOrder } from "@/lib/studies";
import { suggestedManagerComment } from "@/lib/tvet-report";
import { wordingFor } from "@/lib/wording";

import { pageAccess } from "./common";

const SECTION_LEVELS: Record<SchoolSection, string[]> = {
  [SchoolSection.NURSERY]: NURSERY_LEVELS,
  [SchoolSection.PRIMARY]: PRIMARY_LEVELS,
  [SchoolSection.SECONDARY]: SECONDARY_LEVELS,
};

/** Studies: each level with its subject count, the classes, and at TVET the trades and pass lines. */
const overview: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const w = wordingFor(school);
  const [summaries, classes, { academicYear }, canManage] = await Promise.all([
    listLevelSummaries(school),
    listClassesWithCounts(school.id),
    getAcademicContext(school.id),
    canManageStudies(access),
  ]);
  const [trades, passLines] = w.isTvet
    ? await Promise.all([
        listTrades(school.id, academicYear?.id ?? null),
        academicYear ? getPassLines(school.id, academicYear.id) : null,
      ])
    : [[], null];
  const inLevelOrder = levelOrder(school);
  const groups =
    school.category === SchoolCategory.TVET
      ? [{ label: "RTQF levels", levels: TVET_LEVELS }]
      : sectionsOf(school).map((section) => ({ label: SECTION_LABELS[section], levels: SECTION_LEVELS[section] }));

  return {
    summaries,
    groups: groups.map((group) => ({
      label: group.label,
      levels: group.levels.map((level) => ({
        level,
        slug: levelSlug(level),
        subjects: summaries.find((entry) => entry.level === level)?.subjects ?? 0,
      })),
    })),
    classes: [...classes].sort((a, b) => inLevelOrder(a.level, b.level) || a.name.localeCompare(b.name)),
    academicYear,
    canManage,
    trades,
    passLines,
    rtbTrades: canManage && w.isTvet ? rtbTradeIndex() : [],
  };
};

/** One level's subjects (at TVET, modules) with their teachers. */
const level: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const found = levelFromSlug(args.str("level"), school);

  if (!found) {
    return null;
  }

  const w = wordingFor(school);
  const { academicYear } = await getAcademicContext(school.id);
  const [subjects, canManage] = await Promise.all([
    listLevelSubjects(school.id, found, academicYear?.id ?? null),
    canManageStudies(access),
  ]);
  const [teachers, trades] = canManage
    ? await Promise.all([listTeacherOptions(school.id), w.isTvet ? listTradeOptions(school.id) : []])
    : [[], []];

  return {
    level: found,
    slug: levelSlug(found),
    subjects: subjects.map((subject) => ({ ...subject, teacherLines: teacherLines(subject) })),
    canManage,
    teachers,
    trades,
    yearName: academicYear?.name ?? null,
    moduleKindLabels: MODULE_KIND_LABEL,
  };
};

/** A class's subjects this term, each with how far its marking has got. */
const classMarks: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const physicalClass = await findMarksClass(school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = chooseTerm(terms, args.opt("term"));

  if (!term) {
    return { physicalClass, terms, term: null };
  }

  const roster = await termRoster(school.id, physicalClass.id, term);
  const [subjects, permission, expelled, disciplineOn] = await Promise.all([
    listSubjectProgress(school.id, physicalClass, term.id, roster.map((student) => student.id)),
    marksAccess(access, physicalClass),
    listExpelledFromClass(school.id, physicalClass.id),
    canUseFeature(access, "discipline"),
  ]);

  return {
    physicalClass,
    terms,
    term,
    rosterSize: roster.length,
    subjects: subjects.map((subject) => ({
      ...subject,
      progress: subjectProgress(subject),
      mayEnter: mayEnter(permission, subject.id),
    })),
    managesAll: permission.all,
    expelled,
    canUndoExpulsion: access.role !== "STAFF" && disciplineOn,
    canDownloadReportCards: subjects.length > 0 && permission.all,
  };
};

/** One subject's mark sheet for a class and term, and at TVET its year and re-assessments. */
const sheet: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const subjectId = args.str("subjectId");
  const physicalClass = await findMarksClass(school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = chooseTerm(terms, args.opt("term"));

  if (!term) {
    return null;
  }

  const [view, roster, permission] = await Promise.all([
    getMarkSheet(school.id, physicalClass, subjectId, term.id),
    termRoster(school.id, physicalClass.id, term),
    marksAccess(access, physicalClass),
  ]);

  if (!view) {
    return null;
  }

  const classYear = isTvetClass(physicalClass) ? await getClassYear(school.id, physicalClass, terms) : null;
  const yearModule = classYear?.modules.find((module) => module.id === subjectId) ?? null;
  const { subject, sheet: markSheet } = view;
  const canEdit = mayEnter(permission, subject.id);
  const weights: SheetWeights = markSheet ?? {
    maxMarks: subject.maxMarks,
    catPercent: DEFAULT_CAT_PERCENT,
    scheme: newSheetScheme(physicalClass),
  };
  const tests = markSheet?.tests ?? [];
  const tvetKinds = tvetKindsFor(subject.kind);
  const titles = tests.map((test) => test.title);
  const hasExam = tests.some((test) => test.kind === "EXAM");

  return {
    physicalClass,
    terms,
    term,
    subject,
    sheet: markSheet,
    roster,
    weights,
    shares: sheetShares(weights),
    tests,
    gap: markSheet ? sheetGap(weights, tests) : null,
    canEdit,
    canAddTests: canEdit && subject.isActive,
    // What "Add" offers, with the names the website suggests.
    addChoices:
      weights.scheme === "TVET"
        ? tvetKinds.map((kind) => ({ kind, label: TVET_KIND_LABEL[kind], title: nextTestTitle(kind, titles) }))
        : [
            { kind: "CAT", label: "CAT", title: nextTestTitle("CAT", titles) },
            ...(hasExam ? [] : [{ kind: "EXAM", label: "Exam", title: "Exam" }]),
          ],
    analysis:
      canEdit && markSheet && tests.length > 0 && roster.length > 0
        ? sheetAnalysis({
            weights,
            tests,
            studentIds: roster.map((student) => student.id),
            scores: markSheet.scores,
            passLine: sheetPassLine(weights.scheme, subject.kind, classYear?.passLines.lines ?? null),
          })
        : null,
    year:
      classYear && yearModule?.assessed
        ? {
            academicYearName: physicalClass.academicYearName,
            weight: yearModule.weight,
            passLine: yearModule.passLine,
            rows: classYear.rows
              .filter((row) => row.cells[subjectId])
              .map((row) => {
                const cell = row.cells[subjectId]!;

                return {
                  student: row.student,
                  average: cell.year.average,
                  percent: cell.year.percent,
                  provisional: cell.year.provisional,
                  mayReassess: cell.mayReassess,
                  reassessment: cell.reassessment,
                };
              }),
          }
        : null,
  };
};

/** A class's results for a term, or at TVET for the year. */
const results: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const reports = await canManageStudies(access);
  const w = wordingFor(school);
  const physicalClass = await findMarksClass(school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const term = chooseTerm(terms, args.opt("term"));
  const tvet = isTvetClass(physicalClass);

  if (!term) {
    return { physicalClass, terms, term: null, tvet };
  }

  if (tvet && args.opt("view") === "year") {
    const loaded = reports ? await loadTerms(school.id, physicalClass, terms) : null;
    const classYear = await getClassYear(school.id, physicalClass, terms, loaded ?? undefined);
    const assessed = classYear.modules.filter((module) => module.assessed);
    const placed = classYear.rows.filter((row) => row.position !== null);

    return {
      view: "year",
      physicalClass,
      terms,
      term,
      tvet,
      reports,
      classYear,
      assessed,
      yearAverage:
        placed.length > 0 ? roundMark(placed.reduce((sum, row) => sum + row.year.percentage!, 0) / placed.length) : null,
      withNyc: classYear.rows.filter((row) => row.notYetCompetent > 0).length,
      analysis:
        loaded && classYear.rows.length > 0 && assessed.length > 0
          ? yearResultsAnalysis({ classYear, loaded, subjectWord: w.subject })
          : null,
    };
  }

  const [loaded, passLines, expelled, disciplineOn] = await Promise.all([
    reports ? loadTerms(school.id, physicalClass, terms) : null,
    reports && tvet ? getPassLines(school.id, physicalClass.academicYearId) : null,
    listExpelledFromClass(school.id, physicalClass.id),
    canUseFeature(access, "discipline"),
  ]);
  const own = loaded?.find((entry) => entry.term.id === term.id) ?? null;
  const roster = own ? own.roster : await termRoster(school.id, physicalClass.id, term);
  const result = own ? own.results : await getClassResults(school.id, physicalClass, term.id, roster);
  const placed = result.rows.filter((row) => row.position !== null);
  const shown = tvet ? result.subjects.filter((subject) => subject.assessed) : result.subjects;

  return {
    view: "term",
    physicalClass,
    terms,
    term,
    tvet,
    reports,
    subjects: shown,
    notAssessed: tvet ? result.subjects.filter((subject) => !subject.assessed) : [],
    possible: shown.reduce((sum, subject) => sum + subject.maxMarks, 0),
    rows: [...result.rows].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity)),
    average:
      placed.length > 0 ? roundMark(placed.reduce((sum, row) => sum + row.term.percentage!, 0) / placed.length) : null,
    analysis:
      loaded && roster.length > 0 && shown.length > 0
        ? termResultsAnalysis({ results: result, tvet, passLines: passLines?.lines ?? null, loaded, subjectWord: w.subject })
        : null,
    expelled,
    canUndoExpulsion: access.role !== "STAFF" && disciplineOn,
  };
};

/** Report-card remarks, comments and decisions for a term or the year. */
const remarks: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const reports = await canManageStudies(access);
  const physicalClass = await findMarksClass(school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = args.opt("term");
  const annual = requested === "annual";
  const term = annual ? null : chooseTerm(terms, requested);
  const period = annual ? "annual" : (term?.id ?? null);

  if (terms.length === 0 || !period) {
    return { physicalClass, terms, term: null, annual, period: null, reports };
  }

  const tvet = isTvetClass(physicalClass);
  const lastTerm = !annual && term !== null && term.id === terms.at(-1)?.id;
  const [permission, { cards }, classYear, tvetReports] = await Promise.all([
    reportNotesAccess(access, physicalClass),
    getClassReportCards({
      schoolId: school.id,
      physicalClass,
      kind: annual ? "annual" : "term",
      terms: annual ? terms : [term!],
      withConduct: false,
    }),
    tvet && annual ? getClassYear(school.id, physicalClass, terms) : Promise.resolve(null),
    tvet && !lastTerm
      ? getTvetReports({
          schoolId: school.id,
          physicalClass,
          kind: annual ? "annual" : "term",
          terms: annual ? terms : terms.slice(0, terms.findIndex((each) => each.id === term!.id) + 1),
          withConduct: false,
        })
      : Promise.resolve(null),
  ]);
  const suggestions = new Map(
    tvetReports?.reports.map(({ student, report }) => [student.id, suggestedManagerComment(report)]) ?? [],
  );
  const yearRows = new Map(classYear?.rows.map((row) => [row.student.id, row]) ?? []);

  return {
    physicalClass,
    terms,
    term,
    annual,
    period,
    tvet,
    reports,
    permission,
    decisionOptions: tvet
      ? DELIBERATIONS.map((value) => ({ value, label: DELIBERATION_LABELS[value] }))
      : [
          { value: "PROMOTED", label: DECISION_LABELS.PROMOTED },
          { value: "NOT_PROMOTED", label: DECISION_LABELS.NOT_PROMOTED },
        ],
    rows: cards.map(({ student, card, notes }) => ({
      student: { id: student.id, name: student.name, studentNumber: student.studentNumber },
      percentage: classYear
        ? (yearRows.get(student.id)?.year.percentage ?? null)
        : annual
          ? (card.annual?.percentage ?? null)
          : (card.termSummaries[0]?.percentage ?? null),
      position: classYear
        ? (yearRows.get(student.id)?.position ?? null)
        : annual
          ? (card.annual?.position ?? null)
          : (card.termSummaries[0]?.position ?? null),
      classTeacherRemark: annual ? null : (notes.terms[0]?.classTeacherRemark ?? null),
      headTeacherComment: annual ? (notes.year?.headTeacherComment ?? null) : (notes.terms[0]?.headTeacherComment ?? null),
      decision: annual ? ((tvet ? notes.year?.deliberation : notes.year?.decision) ?? null) : null,
      notYetCompetent: classYear ? (yearRows.get(student.id)?.notYetCompetent ?? 0) : null,
      suggestedComment: suggestions.get(student.id) ?? null,
    })),
  };
};

/** The class marksheet: every subject's marks for a term or the year. */
const marksheet: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "studies");
  const { school } = access;
  const physicalClass = await findMarksClass(school.id, args.str("classId"));

  if (!physicalClass) {
    return null;
  }

  const terms = await listClassTerms(school.id, physicalClass.academicYearId);
  const requested = args.opt("term");
  const showYear = requested === ANNUAL_MARKSHEET;
  const term = chooseTerm(terms, showYear ? undefined : requested);

  if (!term) {
    return { physicalClass, terms, term: null };
  }

  const detailed = args.opt("detail") === DETAIL_ON;
  const [reports, full] = await Promise.all([
    canManageStudies(access),
    getMarksheet(school.id, physicalClass, showYear ? { kind: "year", terms } : { kind: "term", term }),
  ]);

  return {
    physicalClass,
    terms,
    term,
    showYear,
    detailed,
    tvet: isTvetClass(physicalClass),
    reports,
    sheet: detailed ? full : marksOnly(full),
    note: detailed ? full.notes.detailed : full.notes.marksOnly,
    annualKey: ANNUAL_MARKSHEET,
    detailKey: DETAIL_ON,
  };
};

export const STUDIES_VIEWS = {
  "studies.overview": overview,
  "studies.level": level,
  "studies.class": classMarks,
  "studies.sheet": sheet,
  "studies.results": results,
  "studies.remarks": remarks,
  "studies.marksheet": marksheet,
} satisfies Record<string, SchoolView>;
