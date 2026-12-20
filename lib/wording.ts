// Relative imports, so the unit tests and verify scripts can load this under
// plain node.
import { SchoolCategory } from "./generated/prisma/enums.ts";

/**
 * The words a school's pages use (TVET, 2026-12-09). A TVET school calls a
 * class a "level" (Level 4 SWD A), its teacher the "level teacher", a
 * subject a "module", and its head teacher the "School Manager"; the RTQF grade a class sits at (Level 3, 4 or 5) is
 * then its "RTQF level". General Education keeps class, subject and level.
 *
 * Only words on screens and downloads change: the database, the URLs
 * (/students/classes/..., /studies/...) and the code keep "class" and
 * "subject" everywhere.
 *
 * Each word comes lower case for the middle of a sentence and capitalised
 * (`Class`, `Classes`) for the start of one or a heading. Title case for
 * buttons and headers is the caller's: `Add ${w.Subject}`.
 */

export type Wording = {
  /** "class" or "level". */
  class: string;
  classes: string;
  Class: string;
  Classes: string;
  /** "class teacher" or "level teacher". */
  classTeacher: string;
  ClassTeacher: string;
  /**
   * The head of the school: "head teacher", or at a TVET school "School
   * Manager" as RTB names the post (2026-12-16; always capitalised).
   */
  headTeacher: string;
  HeadTeacher: string;
  /** "subject" or "module". */
  subject: string;
  subjects: string;
  Subject: string;
  Subjects: string;
  /** The grade a class sits at: "level" or "RTQF level". */
  level: string;
  levels: string;
  Level: string;
  Levels: string;
  /** With its article: "a level" or "an RTQF level". */
  aLevel: string;
  /** "a class" / "a level" and "a subject" / "a module". */
  aClass: string;
  aSubject: string;
  isTvet: boolean;
};

const GENERAL: Wording = {
  class: "class",
  classes: "classes",
  Class: "Class",
  Classes: "Classes",
  classTeacher: "class teacher",
  ClassTeacher: "Class teacher",
  headTeacher: "head teacher",
  HeadTeacher: "Head teacher",
  subject: "subject",
  subjects: "subjects",
  Subject: "Subject",
  Subjects: "Subjects",
  level: "level",
  levels: "levels",
  Level: "Level",
  Levels: "Levels",
  aLevel: "a level",
  aClass: "a class",
  aSubject: "a subject",
  isTvet: false,
};

const TVET: Wording = {
  class: "level",
  classes: "levels",
  Class: "Level",
  Classes: "Levels",
  classTeacher: "level teacher",
  ClassTeacher: "Level teacher",
  headTeacher: "School Manager",
  HeadTeacher: "School Manager",
  subject: "module",
  subjects: "modules",
  Subject: "Module",
  Subjects: "Modules",
  level: "RTQF level",
  levels: "RTQF levels",
  Level: "RTQF level",
  Levels: "RTQF levels",
  aLevel: "an RTQF level",
  aClass: "a level",
  aSubject: "a module",
  isTvet: true,
};

export function wordingFor(school: { category: SchoolCategory }): Wording {
  return school.category === SchoolCategory.TVET ? TVET : GENERAL;
}

/** "1 module", "3 modules": a count with the right word. */
export function countOf(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}
