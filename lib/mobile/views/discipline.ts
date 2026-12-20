import "server-only";

import { canUseFeature } from "@/lib/authz";
import { DISCIPLINE_STARTING_POINTS } from "@/lib/constants";
import { CLASS_DEDUCTION_VIOLATION_NAME, decisionStanding, isBelowRedLine } from "@/lib/discipline";
import { SchoolRole, StudentStatus } from "@/lib/generated/prisma/enums";
import { canResendSms } from "@/lib/messaging/resend-policy";
import type { SchoolView } from "@/lib/mobile/registry";
import { getAcademicContext, listTermsForSchool } from "@/lib/queries/academic";
import {
  averagePoints,
  decisionReasons,
  findDisciplineClass,
  getClassDisciplineRoster,
  getDisciplineDashboard,
  getDisciplineSettings,
  getStudentDisciplineProfile,
  getStudentTermHistory,
  latestDecisionPoints,
  listActiveDecisionTypes,
  listActiveViolations,
  listClassDeductions,
  listDecisionTypes,
  listExpelledFromClass,
  listReportTerms,
  listStudentDecisions,
  listViolations,
  openProposals,
} from "@/lib/queries/discipline";
import { getWallet } from "@/lib/queries/messaging";
import { canManageDiscipline, canManageViolations } from "@/lib/queries/staff";

import { pageAccess } from "./common";

/** Discipline: the term's figures, the students needing a decision, and the classes. */
const overview: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId, "discipline");
  const [dashboard, terms] = await Promise.all([
    getDisciplineDashboard(access.school.id),
    listTermsForSchool(access.school.id),
  ]);

  return {
    ...dashboard,
    belowRedLine: dashboard.belowRedLine.map((student) => ({ ...student, reasons: decisionReasons(student) })),
    startingPoints: DISCIPLINE_STARTING_POINTS,
    terms,
    canChangeTerm: access.role !== SchoolRole.STAFF,
  };
};

/** The school's violations and decisions, and who may change them. */
const violations: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId, "discipline");
  const [list, settings, decisionTypes, canManage, canManageList] = await Promise.all([
    listViolations(access.school.id),
    getDisciplineSettings(access.school.id),
    listDecisionTypes(access.school.id),
    canManageDiscipline(access),
    canManageViolations(access),
  ]);

  return {
    violations: list,
    settings,
    decisionTypes,
    // For "Comes with a decision": the offered ones (a retired one a violation
    // still carries is added by the phone when editing it, as on the website).
    offeredDecisions: decisionTypes
      .filter((decision) => decision.isActive)
      .map(({ id, name, expelsStudent }) => ({ id, name, expelsStudent })),
    canManage,
    canManageList,
    startingPoints: DISCIPLINE_STARTING_POINTS,
  };
};

/** One class's discipline: points this term, whole-class records, expelled students. */
const classView: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "discipline");
  const { school } = access;
  const [canRecordForClass, canAddViolations, canText] = await Promise.all([
    canManageDiscipline(access),
    canManageViolations(access),
    canUseFeature(access, "messaging"),
  ]);
  const entry = await findDisciplineClass(school.id, args.str("classId"));

  if (!entry) {
    return null;
  }

  const { term } = await getAcademicContext(school.id);
  const roster = term ? await getClassDisciplineRoster(school.id, entry.id, term.id) : [];

  const [activeViolations, classDeductions, smsBalance, { redLine }, expelled] = await Promise.all([
    term ? listActiveViolations(school.id) : [],
    canRecordForClass && term ? listClassDeductions(school.id, entry.id, term.id) : [],
    canText && term && roster.length > 0 ? getWallet(school.id).then((wallet) => wallet.balance) : null,
    getDisciplineSettings(school.id),
    listExpelledFromClass(school.id, entry.id),
  ]);

  const [decided, proposals] = term
    ? await Promise.all([
        latestDecisionPoints(
          school.id,
          term.id,
          roster.filter((student) => isBelowRedLine(student.points.current, redLine)).map((student) => student.id),
        ),
        openProposals(school.id, term.id, roster.map((student) => student.id)),
      ])
    : [new Map<string, number>(), new Map<string, unknown[]>()];

  return {
    entry,
    term,
    redLine,
    startingPoints: DISCIPLINE_STARTING_POINTS,
    average: averagePoints(roster),
    roster: roster.map((student) => ({
      ...student,
      standing: decisionStanding(
        student.points.current,
        redLine,
        decided.get(student.id) ?? null,
        proposals.get(student.id)?.length ?? 0,
      ),
    })),
    activeViolations,
    // For a whole-class record: the school's violations, without the reason-only one.
    classViolations: canRecordForClass
      ? activeViolations.filter((violation) => violation.name !== CLASS_DEDUCTION_VIOLATION_NAME)
      : [],
    classDeductionViolationName: CLASS_DEDUCTION_VIOLATION_NAME,
    classDeductions,
    smsBalance,
    expelled,
    canRecordForClass,
    offerClassViolation:
      canRecordForClass && term !== null && term.academicYearId === entry.academicYearId && roster.length > 0,
    canAddViolations,
    canText,
    isMonitor: access.role === "SYSTEM_MONITOR",
    canUndoExpulsion: canRecordForClass,
  };
};

/** One student's discipline: points, records, decisions and earlier terms. */
const studentView: SchoolView = async ({ schoolId, args }) => {
  const access = await pageAccess(schoolId, "discipline");
  const { school } = access;
  const isMonitor = access.role === "SYSTEM_MONITOR";
  const [canText, canResend, managesDiscipline, canAddViolations, { term }] = await Promise.all([
    canUseFeature(access, "messaging"),
    canResendSms(isMonitor),
    canManageDiscipline(access),
    canManageViolations(access),
    getAcademicContext(school.id),
  ]);

  if (!term) {
    return null;
  }

  const profile = await getStudentDisciplineProfile(school.id, args.str("studentId"), term.id);

  if (!profile) {
    return null;
  }

  const [violationList, termHistory, reportTerms, smsBalance, { redLine }, decisions, decisionTypes, proposalsByStudent] =
    await Promise.all([
      listActiveViolations(school.id),
      getStudentTermHistory(school.id, profile.student.id),
      listReportTerms(school.id, term.id),
      canText ? getWallet(school.id).then((wallet) => wallet.balance) : null,
      getDisciplineSettings(school.id),
      listStudentDecisions(school.id, profile.student.id),
      managesDiscipline ? listActiveDecisionTypes(school.id) : [],
      openProposals(school.id, term.id, [profile.student.id]),
    ]);

  const lastDecision = decisions.find((decision) => decision.termId === term.id) ?? null;
  const proposals = proposalsByStudent.get(profile.student.id) ?? [];
  const expelled = profile.student.status === StudentStatus.EXPELLED;

  return {
    ...profile,
    // A record's edit history is shown to System Monitors only, as on the website.
    records: isMonitor ? profile.records : profile.records.map((record) => ({ ...record, edits: [] })),
    term,
    redLine,
    startingPoints: DISCIPLINE_STARTING_POINTS,
    violations: violationList,
    termHistory,
    reportTerms,
    smsBalance,
    decisions,
    decisionTypes,
    proposals,
    hasParent1Phone: Boolean(profile.student.parent1Phone?.trim()),
    lineStanding: decisionStanding(profile.points.current, redLine, lastDecision?.pointsAtDecision ?? null),
    standing: decisionStanding(
      profile.points.current,
      redLine,
      lastDecision?.pointsAtDecision ?? null,
      proposals.length,
    ),
    expelled,
    expulsion: expelled ? (decisions.find((decision) => decision.expelledStudent) ?? null) : null,
    currentUserId: access.user.id,
    canText,
    canResend,
    canEditSms: managesDiscipline,
    canDecide: managesDiscipline,
    canTakeDecision: managesDiscipline && redLine !== null && !expelled,
    canDelete: managesDiscipline,
    canAddViolations,
    isMonitor,
  };
};

export const DISCIPLINE_VIEWS = {
  "discipline.overview": overview,
  "discipline.violations": violations,
  "discipline.class": classView,
  "discipline.student": studentView,
} satisfies Record<string, SchoolView>;
