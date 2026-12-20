import "server-only";

import { requireSchoolAdmin } from "@/lib/authz";
import type { SchoolView } from "@/lib/mobile/registry";
import { listDeleted } from "@/lib/queries/deleted";
import { listSchoolInvoices } from "@/lib/queries/invoices";
import { getProfileEditor, getSchoolCalendar } from "@/lib/queries/settings";

import { pageAccess } from "./common";

/** Settings (administrators and System Monitors): the school's profile, calendar and invoices. */
const settings: SchoolView = async ({ schoolId }) => {
  const { school } = await requireSchoolAdmin(schoolId);
  const [calendar, editor, invoices] = await Promise.all([
    getSchoolCalendar(school.id),
    getProfileEditor(school.id),
    listSchoolInvoices(school.id),
  ]);

  return { calendar, editor, invoices };
};

/** Deleted students, staff and discipline records (System Monitors only), with Restore. */
const deleted: SchoolView = async ({ schoolId }) => {
  const access = await pageAccess(schoolId);

  if (!access.isMonitor) {
    return null;
  }

  return listDeleted(access.school.id);
};

export const SETTINGS_VIEWS = {
  settings,
  deleted,
} satisfies Record<string, SchoolView>;
