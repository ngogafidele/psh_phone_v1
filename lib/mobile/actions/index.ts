import "server-only";

import {
  createDecisionTypeAction,
  deleteDecisionAction,
  recordDecisionAction,
  textDecisionParentAction,
  toggleDecisionTypeAction,
  undoExpulsionAction,
  updateDecisionTypeAction,
} from "@/app/schools/[schoolId]/(workspace)/discipline/decision-actions";
import {
  createViolationAction,
  editClassDeductionAction,
  editDisciplineRecordAction,
  recordClassViolationAction,
  recordViolationAction,
  setCurrentTermAction,
  setRedLineAction,
  toggleViolationAction,
  updateViolationAction,
} from "@/app/schools/[schoolId]/(workspace)/discipline/actions";
import {
  grantPermissionAction,
  markReturnedAction,
  textParentAction,
} from "@/app/schools/[schoolId]/(workspace)/permissions/actions";
import {
  createNextAcademicYearAction,
  makeTermCurrentAction,
  updateSchoolProfileAction,
  updateTermDatesAction,
} from "@/app/schools/[schoolId]/(workspace)/settings/actions";
import {
  changeStaffRoleAction,
  createAssignmentAction,
  createLeaveRequestAction,
  createStaffMemberAction,
  decideLeaveRequestAction,
  endAssignmentAction,
  recordAttendanceAction,
  resetStaffPasswordAction,
  setDisciplineManagerAction,
  setStudiesManagerAction,
  updateStaffMemberAction,
} from "@/app/schools/[schoolId]/(workspace)/staff/actions";
import {
  createClassAction,
  createStudentAction,
  deleteClassAction,
  dropStudentAction,
  enrollExistingStudentAction,
  updateClassAction,
  updateStudentAction,
} from "@/app/schools/[schoolId]/(workspace)/students/actions";
import {
  commitStudentImportAction,
  previewStudentImportAction,
} from "@/app/schools/[schoolId]/(workspace)/students/import/actions";
import {
  createSubjectAction,
  deleteModuleAction,
  toggleSubjectAction,
  updateSubjectAction,
} from "@/app/schools/[schoolId]/(workspace)/studies/actions";
import {
  createAssessmentAction,
  deleteAssessmentAction,
  saveMarksAction,
  updateAssessmentAction,
} from "@/app/schools/[schoolId]/(workspace)/studies/classes/actions";
import {
  commitMarksImportAction,
  previewMarksImportAction,
} from "@/app/schools/[schoolId]/(workspace)/studies/classes/marks-import-actions";
import { saveReportNotesAction } from "@/app/schools/[schoolId]/(workspace)/studies/classes/report-notes-actions";
import { addFromRtbAction, loadRtbLevelAction } from "@/app/schools/[schoolId]/(workspace)/studies/rtb-actions";
import {
  createTradeAction,
  deleteTradeAction,
  toggleTradeAction,
  updateTradeAction,
} from "@/app/schools/[schoolId]/(workspace)/studies/trade-actions";
import { savePassLinesAction, saveReassessmentsAction } from "@/app/schools/[schoolId]/(workspace)/studies/tvet-actions";
import {
  removeLessonAction,
  saveBellScheduleAction,
  saveLessonAction,
} from "@/app/schools/[schoolId]/(workspace)/timetable/actions";
import {
  deleteDisciplineRecordAction,
  deleteStaffMemberAction,
  deleteStudentAction,
  restoreDisciplineRecordAction,
  restoreStaffMemberAction,
  restoreStudentAction,
  undoClassDeductionAction,
} from "@/lib/actions/deletions";
import {
  checkAllSentAction,
  checkSmsDeliveryAction,
  requestCreditAction,
  resendDisciplineNoticeAction,
  resendFailedDisciplineNoticesAction,
  retryBroadcastAction,
  sendBroadcastAction,
} from "@/lib/actions/messaging";
import {
  listNoticeMessagesAction,
  previewDecisionNoticeAction,
  previewDecisionTextAction,
  previewPermissionNoticeAction,
  previewPermissionTextAction,
  previewResendNoticeAction,
  previewViolationNoticeAction,
} from "@/lib/actions/notice-texts";
import { removeProfilePhotoAction, uploadProfilePhotoAction } from "@/lib/actions/profile-photos";
import { searchStudentsAction } from "@/lib/actions/student-search";
import { markSupportReadAction, sendSupportMessageAction } from "@/lib/actions/support";
import { BadInput, type SchoolAction } from "@/lib/mobile/registry";

/**
 * Every Server Action a school's pages use, by the name the phone calls it.
 * Each line only adapts the phone's request to the action's own arguments:
 * `form` is what the website's form posts, `args` the ids the website binds.
 * The actions check access, roles, feature switches and their inputs
 * themselves, exactly as for the website.
 *
 * Not offered: a System Monitor's "view as" (lib/actions/view-as.ts), which is
 * a cookie for the website's pages; on the phone a monitor always acts as
 * themselves, as every action already does.
 */
export const SCHOOL_ACTIONS: Record<string, SchoolAction> = {
  // Students
  "students.searchStudents": (s, { args }) => searchStudentsAction(s, args.opt("q") ?? ""),
  "students.createClass": (s, { form }) => createClassAction(s, form),
  "students.updateClass": (s, { form }) => updateClassAction(s, form),
  "students.deleteClass": (s, { form }) => deleteClassAction(s, form),
  "students.createStudent": (s, { form }) => createStudentAction(s, form),
  "students.updateStudent": (s, { form }) => updateStudentAction(s, form),
  "students.enrollExisting": (s, { form, args }) => enrollExistingStudentAction(s, args.str("classId"), form),
  "students.drop": (s, { form, args }) => dropStudentAction(s, args.str("classId"), form),
  "students.importPreview": (s, { form }) => previewStudentImportAction(s, form),
  "students.importCommit": (s, { form }) => commitStudentImportAction(s, form),
  "students.delete": (s, { args }) => deleteStudentAction(s, args.str("studentId")),
  "students.restore": (s, { args }) => restoreStudentAction(s, args.str("studentId")),
  "photos.upload": (s, { form }) => uploadProfilePhotoAction(s, form),
  "photos.remove": (s, { form }) => removeProfilePhotoAction(s, form),

  // Staff
  "staff.create": (s, { form }) => createStaffMemberAction(s, form),
  "staff.update": (s, { form, args }) => updateStaffMemberAction(s, args.str("staffMemberId"), form),
  "staff.resetPassword": (s, { args }) => resetStaffPasswordAction(s, args.str("staffMemberId")),
  "staff.changeRole": (s, { args }) => changeStaffRoleAction(s, args.str("staffMemberId"), args.str("role")),
  "staff.setStudiesManager": (s, { args }) => setStudiesManagerAction(s, args.str("staffMemberId"), args.bool("on")),
  "staff.setDisciplineManager": (s, { args }) =>
    setDisciplineManagerAction(s, args.str("staffMemberId"), args.bool("on")),
  "staff.createAssignment": (s, { form }) => createAssignmentAction(s, form),
  "staff.endAssignment": (s, { form }) => endAssignmentAction(s, form),
  "staff.recordAttendance": (s, { form }) => recordAttendanceAction(s, form),
  "staff.createLeave": (s, { form }) => createLeaveRequestAction(s, form),
  "staff.decideLeave": (s, { form }) => decideLeaveRequestAction(s, form),
  "staff.delete": (s, { args }) => deleteStaffMemberAction(s, args.str("staffMemberId")),
  "staff.restore": (s, { args }) => restoreStaffMemberAction(s, args.str("staffMemberId")),

  // Discipline
  "discipline.createViolation": (s, { form }) => createViolationAction(s, form),
  "discipline.updateViolation": (s, { form }) => updateViolationAction(s, form),
  "discipline.toggleViolation": (s, { form }) => toggleViolationAction(s, form),
  "discipline.setRedLine": (s, { form }) => setRedLineAction(s, form),
  "discipline.record": (s, { form }) => recordViolationAction(s, form),
  "discipline.recordClass": (s, { form, args }) => recordClassViolationAction(s, args.str("classId"), form),
  "discipline.editClassDeduction": (s, { form, args }) =>
    editClassDeductionAction(s, args.str("classDeductionId"), form),
  "discipline.undoClassDeduction": (s, { args }) => undoClassDeductionAction(s, args.str("classDeductionId")),
  "discipline.editRecord": (s, { form }) => editDisciplineRecordAction(s, form),
  "discipline.deleteRecord": (s, { args }) => deleteDisciplineRecordAction(s, args.str("recordId")),
  "discipline.restoreRecord": (s, { args }) => restoreDisciplineRecordAction(s, args.str("recordId")),
  "discipline.setCurrentTerm": (s, { form }) => setCurrentTermAction(s, form),
  "discipline.createDecisionType": (s, { form }) => createDecisionTypeAction(s, form),
  "discipline.updateDecisionType": (s, { form }) => updateDecisionTypeAction(s, form),
  "discipline.toggleDecisionType": (s, { form }) => toggleDecisionTypeAction(s, form),
  "discipline.recordDecision": (s, { form }) => recordDecisionAction(s, form),
  "discipline.textDecisionParent": (s, { form }) => textDecisionParentAction(s, form),
  "discipline.deleteDecision": (s, { args }) => deleteDecisionAction(s, args.str("decisionId")),
  "discipline.undoExpulsion": (s, { args }) => undoExpulsionAction(s, args.str("studentId")),
  "discipline.resendNotice": (s, { args }) =>
    resendDisciplineNoticeAction(s, args.str("disciplineRecordId"), args.opt("smsBody")),
  "discipline.resendFailedNotices": (s) => resendFailedDisciplineNoticesAction(s),

  // The wording of a text before it is sent, and the texts sent about a record
  "notices.previewViolation": (s, { form }) => previewViolationNoticeAction(s, form),
  "notices.previewResend": (s, { args }) => previewResendNoticeAction(s, args.str("disciplineRecordId")),
  "notices.previewPermission": (s, { form }) => previewPermissionNoticeAction(s, form),
  "notices.previewPermissionText": (s, { args }) => previewPermissionTextAction(s, args.str("permissionId")),
  "notices.previewDecision": (s, { form }) => previewDecisionNoticeAction(s, form),
  "notices.previewDecisionText": (s, { args }) => previewDecisionTextAction(s, args.str("decisionId")),
  "notices.list": (s, { args }) => {
    const subject = args.has("disciplineRecordId")
      ? { disciplineRecordId: args.str("disciplineRecordId") }
      : args.has("permissionId")
        ? { permissionId: args.str("permissionId") }
        : args.has("disciplineDecisionId")
          ? { disciplineDecisionId: args.str("disciplineDecisionId") }
          : null;

    if (!subject) {
      throw new BadInput("Say which record's texts to show.");
    }

    return listNoticeMessagesAction(s, subject);
  },

  // Permissions
  "permissions.grant": (s, { form }) => grantPermissionAction(s, form),
  "permissions.textParent": (s, { form }) => textParentAction(s, form),
  "permissions.markReturned": (s, { form }) => markReturnedAction(s, form),

  // Messaging
  "messaging.send": (s, { args }) => sendBroadcastAction(s, args.raw("input") as Parameters<typeof sendBroadcastAction>[1]),
  "messaging.retry": (s, { args }) => retryBroadcastAction(s, args.str("broadcastId")),
  "messaging.checkDelivery": (s, { args }) => checkSmsDeliveryAction(s, args.str("smsMessageId")),
  "messaging.checkAll": (s) => checkAllSentAction(s),
  "messaging.requestCredit": (s, { form }) => requestCreditAction(s, form),

  // Studies
  "studies.createSubject": (s, { form, args }) => createSubjectAction(s, args.str("level"), form),
  "studies.updateSubject": (s, { form }) => updateSubjectAction(s, form),
  "studies.toggleSubject": (s, { form }) => toggleSubjectAction(s, form),
  "studies.deleteModule": (s, { form }) => deleteModuleAction(s, form),
  "studies.createTrade": (s, { form }) => createTradeAction(s, form),
  "studies.updateTrade": (s, { form }) => updateTradeAction(s, form),
  "studies.toggleTrade": (s, { form }) => toggleTradeAction(s, form),
  "studies.deleteTrade": (s, { form }) => deleteTradeAction(s, form),
  "studies.loadRtbLevel": (s, { args }) => loadRtbLevelAction(s, { trade: args.str("trade"), level: args.str("level") }),
  "studies.addFromRtb": (s, { args }) =>
    addFromRtbAction(s, args.raw("input") as Parameters<typeof addFromRtbAction>[1]),
  "studies.savePassLines": (s, { form }) => savePassLinesAction(s, form),
  "studies.saveReassessments": (s, { args }) => saveReassessmentsAction(s, args.raw("input")),
  "studies.createAssessment": (s, { form }) => createAssessmentAction(s, form),
  "studies.updateAssessment": (s, { form }) => updateAssessmentAction(s, form),
  "studies.deleteAssessment": (s, { form }) => deleteAssessmentAction(s, form),
  "studies.saveMarks": (s, { args }) => saveMarksAction(s, args.raw("input") as Parameters<typeof saveMarksAction>[1]),
  "studies.marksImportPreview": (s, { form }) => previewMarksImportAction(s, form),
  "studies.marksImportCommit": (s, { form }) => commitMarksImportAction(s, form),
  "studies.saveReportNotes": (s, { args }) =>
    saveReportNotesAction(s, args.raw("input") as Parameters<typeof saveReportNotesAction>[1]),

  // Timetable
  "timetable.saveBellSchedule": (s, { args }) =>
    saveBellScheduleAction(s, args.str("section"), args.opt("version") ?? null, args.raw("input"), args.opt("confirmKey") ?? null),
  "timetable.saveLesson": (s, { args }) => saveLessonAction(s, args.str("classId"), args.raw("input")),
  "timetable.removeLesson": (s, { args }) =>
    removeLessonAction(s, args.str("classId"), args.int("weekday"), args.int("period"), args.str("version")),

  // Settings
  "settings.updateProfile": (s, { form }) => updateSchoolProfileAction(s, form),
  "settings.makeTermCurrent": (s, { args }) => makeTermCurrentAction(s, args.str("termId")),
  "settings.createNextYear": (s) => createNextAcademicYearAction(s),
  "settings.updateTermDates": (s, { form, args }) => updateTermDatesAction(s, args.str("termId"), form),

  // Help: the school's support chat with the System Monitors
  "support.send": (s, { form }) => sendSupportMessageAction(s, form),
  "support.markRead": async (s, { args }) => {
    await markSupportReadAction(s, args.str("messageId"));

    return { ok: true };
  },
};
