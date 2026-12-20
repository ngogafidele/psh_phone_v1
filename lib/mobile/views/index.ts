import "server-only";

import type { SchoolView } from "@/lib/mobile/registry";

import { DISCIPLINE_VIEWS } from "./discipline";
import { MESSAGING_VIEWS } from "./messaging";
import { SETTINGS_VIEWS } from "./settings";
import { STAFF_VIEWS } from "./staff";
import { STUDENT_VIEWS } from "./students";
import { STUDIES_VIEWS } from "./studies";
import { TIMETABLE_VIEWS } from "./timetable";

/** Every school screen's data, by name (see lib/mobile/registry.ts). */
export const SCHOOL_VIEWS: Record<string, SchoolView> = {
  ...STUDENT_VIEWS,
  ...STAFF_VIEWS,
  ...DISCIPLINE_VIEWS,
  ...MESSAGING_VIEWS,
  ...STUDIES_VIEWS,
  ...TIMETABLE_VIEWS,
  ...SETTINGS_VIEWS,
};
