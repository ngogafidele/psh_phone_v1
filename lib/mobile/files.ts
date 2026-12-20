import "server-only";

import { GET as r0 } from "@/app/schools/[schoolId]/(workspace)/deleted/export/route";
import { GET as r1 } from "@/app/schools/[schoolId]/(workspace)/discipline/classes/[classId]/export/route";
import { GET as r2 } from "@/app/schools/[schoolId]/(workspace)/discipline/export/route";
import { GET as r3 } from "@/app/schools/[schoolId]/(workspace)/discipline/students/[studentId]/export/route";
import { GET as r4 } from "@/app/schools/[schoolId]/(workspace)/discipline/students/[studentId]/report/route";
import { GET as r5 } from "@/app/schools/[schoolId]/(workspace)/discipline/violations/download/route";
import { GET as r6 } from "@/app/schools/[schoolId]/(workspace)/discipline/violations/export/route";
import { GET as r7 } from "@/app/schools/[schoolId]/(workspace)/messaging/[broadcastId]/export/route";
import { GET as r8 } from "@/app/schools/[schoolId]/(workspace)/messaging/export/route";
import { GET as r9 } from "@/app/schools/[schoolId]/(workspace)/permissions/[permissionId]/slip/route";
import { GET as r10 } from "@/app/schools/[schoolId]/(workspace)/permissions/export/route";
import { GET as r11 } from "@/app/schools/[schoolId]/(workspace)/settings/invoices/[invoiceId]/pdf/route";
import { GET as r12 } from "@/app/schools/[schoolId]/(workspace)/settings/invoices/download/route";
import { GET as r13 } from "@/app/schools/[schoolId]/(workspace)/staff/[staffId]/export/route";
import { GET as r14 } from "@/app/schools/[schoolId]/(workspace)/staff/export/route";
import { GET as r15 } from "@/app/schools/[schoolId]/(workspace)/students/[studentId]/export/route";
import { GET as r16 } from "@/app/schools/[schoolId]/(workspace)/students/classes/[classId]/download/route";
import { GET as r17 } from "@/app/schools/[schoolId]/(workspace)/students/classes/[classId]/export/route";
import { GET as r18 } from "@/app/schools/[schoolId]/(workspace)/students/export/route";
import { GET as r19 } from "@/app/schools/[schoolId]/(workspace)/students/import/template/route";
import { GET as r20 } from "@/app/schools/[schoolId]/(workspace)/students/list/download/route";
import { GET as r21 } from "@/app/schools/[schoolId]/(workspace)/students/list/export/route";
import { GET as r22 } from "@/app/schools/[schoolId]/(workspace)/studies/[level]/export/route";
import { GET as r23 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/export/route";
import { GET as r24 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/marksheet/export/route";
import { GET as r25 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/report-cards/route";
import { GET as r26 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/results/export/route";
import { GET as r27 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/subjects/[subjectId]/export/route";
import { GET as r28 } from "@/app/schools/[schoolId]/(workspace)/studies/classes/[classId]/subjects/[subjectId]/marks-template/route";
import { GET as r29 } from "@/app/schools/[schoolId]/(workspace)/studies/export/route";
import { GET as r30 } from "@/app/schools/[schoolId]/(workspace)/timetable/classes/[classId]/export/route";
import { GET as r31 } from "@/app/schools/[schoolId]/(workspace)/timetable/classes/export/route";
import { GET as r32 } from "@/app/schools/[schoolId]/(workspace)/timetable/teachers/[staffMemberId]/export/route";
import { GET as r33 } from "@/app/schools/[schoolId]/(workspace)/timetable/teachers/export/route";
import { GET as r34 } from "@/app/schools/[schoolId]/export/route";
import { GET as r35 } from "@/app/schools/[schoolId]/support/images/[imageId]/route";
import { GET as r36 } from "@/app/schools/[schoolId]/support/messages/route";
import { GET as r37 } from "@/app/schools/[schoolId]/support/unread/route";
import { GET as r38 } from "@/app/system/contract/route";
import { GET as r39 } from "@/app/system/finances/budgets/[period]/export/route";
import { GET as r40 } from "@/app/system/finances/budgets/route";
import { GET as r41 } from "@/app/system/finances/invoices/[invoiceId]/pdf/route";
import { GET as r42 } from "@/app/system/finances/invoices/download/route";
import { GET as r43 } from "@/app/system/support/images/[imageId]/route";
import { GET as r44 } from "@/app/system/support/waiting/route";
import type { FileRoute } from "@/lib/mobile/generic";

/**
 * The website's downloads (PDF and Excel) and its few JSON GET routes (the
 * support chat's), by their path below /schools/{id} or /system. The phone's
 * files routes run these same handlers with the phone's user set, so a file
 * is checked, built and named exactly as for the website. Generated from the
 * route.ts files under app/schools and app/system; add a line when the
 * website gains a download.
 */
export const SCHOOL_FILES: readonly FileRoute[] = [
  { pattern: "deleted/export", handler: r0 },
  { pattern: "discipline/classes/:classId/export", handler: r1 },
  { pattern: "discipline/export", handler: r2 },
  { pattern: "discipline/students/:studentId/export", handler: r3 },
  { pattern: "discipline/students/:studentId/report", handler: r4 },
  { pattern: "discipline/violations/download", handler: r5 },
  { pattern: "discipline/violations/export", handler: r6 },
  { pattern: "messaging/:broadcastId/export", handler: r7 },
  { pattern: "messaging/export", handler: r8 },
  { pattern: "permissions/:permissionId/slip", handler: r9 },
  { pattern: "permissions/export", handler: r10 },
  { pattern: "settings/invoices/:invoiceId/pdf", handler: r11 },
  { pattern: "settings/invoices/download", handler: r12 },
  { pattern: "staff/:staffId/export", handler: r13 },
  { pattern: "staff/export", handler: r14 },
  { pattern: "students/:studentId/export", handler: r15 },
  { pattern: "students/classes/:classId/download", handler: r16 },
  { pattern: "students/classes/:classId/export", handler: r17 },
  { pattern: "students/export", handler: r18 },
  { pattern: "students/import/template", handler: r19 },
  { pattern: "students/list/download", handler: r20 },
  { pattern: "students/list/export", handler: r21 },
  { pattern: "studies/:level/export", handler: r22 },
  { pattern: "studies/classes/:classId/export", handler: r23 },
  { pattern: "studies/classes/:classId/marksheet/export", handler: r24 },
  { pattern: "studies/classes/:classId/report-cards", handler: r25 },
  { pattern: "studies/classes/:classId/results/export", handler: r26 },
  { pattern: "studies/classes/:classId/subjects/:subjectId/export", handler: r27 },
  { pattern: "studies/classes/:classId/subjects/:subjectId/marks-template", handler: r28 },
  { pattern: "studies/export", handler: r29 },
  { pattern: "timetable/classes/:classId/export", handler: r30 },
  { pattern: "timetable/classes/export", handler: r31 },
  { pattern: "timetable/teachers/:staffMemberId/export", handler: r32 },
  { pattern: "timetable/teachers/export", handler: r33 },
  { pattern: "export", handler: r34 },
  { pattern: "support/images/:imageId", handler: r35 },
  { pattern: "support/messages", handler: r36 },
  { pattern: "support/unread", handler: r37 },
];

export const SYSTEM_FILES: readonly FileRoute[] = [
  { pattern: "contract", handler: r38 },
  { pattern: "finances/budgets/:period/export", handler: r39 },
  { pattern: "finances/budgets", handler: r40 },
  { pattern: "finances/invoices/:invoiceId/pdf", handler: r41 },
  { pattern: "finances/invoices/download", handler: r42 },
  { pattern: "support/images/:imageId", handler: r43 },
  { pattern: "support/waiting", handler: r44 },
];
