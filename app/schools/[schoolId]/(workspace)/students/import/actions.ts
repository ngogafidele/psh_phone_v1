"use server";

import { revalidatePath } from "next/cache";

import { getSchoolAccess } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { readWorkbook } from "@/lib/excel/read";
import {
  identityKey,
  importStudentsIntoClass,
  kigaliToday,
  parseStudentWorkbook,
  registerImportedStudents,
  STUDENT_IMPORT_COLUMNS,
  type ImportedStudentData,
  type StudentImportField,
} from "@/lib/excel/student-import";
import { formatDate, GENDER_LABELS } from "@/lib/format";
import { normaliseRwandanPhone } from "@/lib/messaging/provider";
import type { School } from "@/lib/generated/prisma/client";
import { studentNumberStem } from "@/lib/queries/students";
import { importStudentSchema, toUtcDate } from "@/lib/schemas/students";
import { wordingFor } from "@/lib/wording";

/**
 * Registering students from an Excel file, in two steps.
 *
 *   preview — read the file, validate every row, report what would happen
 *   commit  — do it again from scratch, and write only if every row is valid
 *
 * The commit re-reads the uploaded file rather than trusting anything the
 * preview returned: the preview's answer went to the browser, and anything
 * that has been to the browser is a request, not a fact. Both steps open the
 * same way as every other action — resolve access, never trust the schoolId.
 *
 * All or nothing. A file with any invalid row writes nothing, so a school never
 * has to work out which half of a spreadsheet made it in.
 *
 * Two places to import from:
 *   - the Students List: every row becomes a new student, no class. A row that
 *     looks like a registered student is only a warning — twins and namesakes
 *     exist — as is a Parent 1 phone that is not a Rwandan mobile.
 *   - a class page (`classId` in the form): new students are registered and
 *     enrolled in that class, and a row matching exactly one registered student
 *     moves that student into the class instead of registering them again. A
 *     row matching several cannot be resolved and blocks the file. Capacity is
 *     not enforced (a decision); the preview warns when the class goes over.
 *
 * System Monitors only: hundreds of students at once, with generated IDs that
 * cannot be withdrawn, is a records decision.
 */

export type ImportRowIssue = { row: number; messages: string[] };

export type ImportPreviewRow = {
  row: number;
  name: string;
  gender: string;
  dateOfBirth: string;
  parent1Phone: string | null;
  /** On a class import: an already-registered student, moved rather than created. */
  registeredAs: string | null;
};

export type ImportPreviewResult =
  | {
      ok: true;
      sheetName: string;
      total: number;
      /** Rows that will import: new students, plus registered ones moved in. */
      valid: number;
      /** Rows that block the import. Capped; `errorCount` is the full count. */
      errors: ImportRowIssue[];
      errorCount: number;
      /** Rows that import, but deserve a look. */
      warnings: ImportRowIssue[];
      warningCount: number;
      sample: ImportPreviewRow[];
      ignoredHeaders: string[];
      /** Present for a class import. */
      target: {
        className: string;
        toRegister: number;
        toMove: number;
        /** Rows naming a student already in this class: nothing to do. */
        alreadyIn: number;
        /** Set when the class would go over its capacity. */
        capacityNote: string | null;
      } | null;
    }
  | { ok: false; error: string };

export type ImportCommitResult =
  | {
      ok: true;
      created: number;
      firstNumber: string | null;
      lastNumber: string | null;
      /** Already-registered students moved into the class (class imports only). */
      moved: number;
    }
  | { ok: false; error: string };

const GENERIC_DENIAL = "You do not have access to this school.";
const MONITOR_ONLY = "Only a System Monitor can import students.";

/** Enough to fix a file by; the count says how many more there are. */
const ISSUE_LIMIT = 100;
const SAMPLE_SIZE = 8;

const LABELS = Object.fromEntries(
  STUDENT_IMPORT_COLUMNS.map((column) => [column.field, column.header]),
) as Record<StudentImportField, string>;

type TargetClass = {
  id: string;
  name: string;
  academicYearId: string;
  capacity: number;
  /** Active enrolments now. */
  enrolled: number;
};

type CheckedFile = {
  school: School;
  sheetName: string;
  total: number;
  /** New students, in file order. */
  students: { row: number; data: ImportedStudentData }[];
  /** Registered students a class import moves in. */
  moves: { row: number; studentId: string; studentNumber: string; data: ImportedStudentData }[];
  alreadyIn: number;
  target: TargetClass | null;
  errors: ImportRowIssue[];
  warnings: ImportRowIssue[];
  ignoredHeaders: string[];
};

type Registered = { id: string; studentNumber: string };

async function checkFile(
  schoolId: string,
  formData: FormData,
): Promise<{ ok: true; checked: CheckedFile } | { ok: false; error: string }> {
  const access = await getSchoolAccess(schoolId);

  if (!access) {
    return { ok: false, error: GENERIC_DENIAL };
  }

  // Importing is the System Monitor's job, in every school.
  if (access.role !== "SYSTEM_MONITOR") {
    return { ok: false, error: MONITOR_ONLY };
  }

  const { school } = access;
  const w = wordingFor(school);
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose an Excel file to import." };
  }

  // A class id is a request like any other: it must be a class of this school.
  const classId = formData.get("classId");
  let target: TargetClass | null = null;

  if (typeof classId === "string" && classId !== "") {
    const found = await prisma.physicalClass.findFirst({
      where: { id: classId, schoolId: school.id },
      select: {
        id: true,
        name: true,
        academicYearId: true,
        capacity: true,
        _count: { select: { enrollments: { where: { isActive: true } } } },
      },
    });

    if (!found) {
      return { ok: false, error: `That ${w.class} does not belong to this school.` };
    }

    target = {
      id: found.id,
      name: found.name,
      academicYearId: found.academicYearId,
      capacity: found.capacity,
      enrolled: found._count.enrollments,
    };
  }

  const read = await readWorkbook(new Uint8Array(await file.arrayBuffer()));

  if (!read.ok) {
    return read;
  }

  const sheet = parseStudentWorkbook(read.workbook);

  if (!sheet.ok) {
    return sheet;
  }

  // Registered here already: same name and date of birth. On a class import,
  // also who is in that class now.
  const [existing, members] = await Promise.all([
    prisma.student.findMany({
      // A deleted student is never matched, so a row is never moved onto them.
      where: { schoolId: school.id, deletedAt: null },
      select: { id: true, name: true, dateOfBirth: true, studentNumber: true },
    }),
    target
      ? prisma.studentClassEnrollment.findMany({
          where: { schoolId: school.id, classId: target.id, isActive: true },
          select: { studentId: true },
        })
      : Promise.resolve([]),
  ]);

  const registered = new Map<string, Registered[]>();
  const inTarget = new Set(members.map((member) => member.studentId));

  for (const student of existing) {
    const key = identityKey(student.name, student.dateOfBirth?.toISOString().slice(0, 10));
    registered.set(key, [...(registered.get(key) ?? []), { id: student.id, studentNumber: student.studentNumber }]);
  }

  const students: CheckedFile["students"] = [];
  const moves: CheckedFile["moves"] = [];
  const errors: ImportRowIssue[] = [];
  const warnings: ImportRowIssue[] = [];
  let alreadyIn = 0;

  for (const row of sheet.rows) {
    const messages: string[] = Object.values(row.problems);

    // The import's own schema: the form's rules, with only the name
    // required. Fields the parser already could not read are not
    // reported twice.
    const parsed = importStudentSchema.safeParse(row.input);

    if (!parsed.success) {
      const fieldErrors = parsed.error.flatten().fieldErrors as Record<
        string,
        string[] | undefined
      >;

      for (const [field, fieldMessages] of Object.entries(fieldErrors)) {
        if (!fieldMessages?.length || field in row.problems) continue;

        const label = LABELS[field as StudentImportField] ?? field;
        messages.push(`${label}: ${fieldMessages[0]}`);
      }
    }

    if (messages.length > 0 || !parsed.success) {
      errors.push({ row: row.rowNumber, messages });
      continue;
    }

    const data = parsed.data;
    const who = data.dateOfBirth
      ? `${data.name}, born ${formatDate(toUtcDate(data.dateOfBirth))},`
      : `${data.name}, with no date of birth,`;
    const matches = registered.get(identityKey(data.name, data.dateOfBirth)) ?? [];

    const record: ImportedStudentData = {
      name: data.name,
      gender: data.gender ?? null,
      dateOfBirth: data.dateOfBirth ? toUtcDate(data.dateOfBirth) : null,
      // The parser has already put today in a blank cell.
      admissionDate: toUtcDate(data.admissionDate ?? kigaliToday()),
      status: data.status,
      phone: data.phone ?? null,
      email: data.email ?? null,
      parent1Name: data.parent1Name ?? null,
      parent1Phone: data.parent1Phone ?? null,
      parent2Name: data.parent2Name ?? null,
      parent2Phone: data.parent2Phone ?? null,
      district: data.district ?? null,
      sector: data.sector ?? null,
      cell: data.cell ?? null,
      village: data.village ?? null,
    };

    if (target && matches.length > 1) {
      errors.push({
        row: row.rowNumber,
        messages: [
          `${who} matches ${matches.length} registered students (${matches.map((m) => m.studentNumber).join(", ")}). Remove the row and add the right one with Enrol Student.`,
        ],
      });
      continue;
    }

    if (target && matches.length === 1) {
      const match = matches[0]!;

      if (inTarget.has(match.id)) {
        alreadyIn += 1;
        warnings.push({
          row: row.rowNumber,
          messages: [`${who} is already in this ${w.class} as ${match.studentNumber}; nothing to do.`],
        });
      } else {
        moves.push({ row: row.rowNumber, studentId: match.id, studentNumber: match.studentNumber, data: record });
        warnings.push({
          row: row.rowNumber,
          messages: [
            `${who} is already registered as ${match.studentNumber}, and will be moved into this ${w.class} rather than registered again. Their details are not changed.`,
          ],
        });
      }
      continue;
    }

    // One entry per row, however many things it has to say.
    const notes: string[] = [];

    if (matches.length > 0) {
      notes.push(`${who} is already registered as ${matches.map((m) => m.studentNumber).join(", ")}.`);
    }

    // A missing or mistyped number does not stop the import: it is kept as
    // written, so someone can correct it later, and flagged because SMS cannot
    // reach it. The student's row in the roster carries the same flag.
    if (!data.parent1Phone) {
      notes.push(
        "Parent 1 phone is empty. The student is imported, but SMS cannot reach their parent until a number is added on the student's profile.",
      );
    } else if (normaliseRwandanPhone(data.parent1Phone) === null) {
      notes.push(
        `Parent 1 phone "${data.parent1Phone}" is not a Rwandan mobile number. It is imported as written, but SMS cannot reach it until it is corrected on the student's profile.`,
      );
    }

    if (notes.length > 0) {
      warnings.push({ row: row.rowNumber, messages: notes });
    }

    students.push({ row: row.rowNumber, data: record });
  }

  // The same registered student named twice in one file is caught by the
  // parser's duplicate check, so `moves` never holds a student twice.

  return {
    ok: true,
    checked: {
      school,
      sheetName: sheet.sheetName,
      total: sheet.rows.length,
      students,
      moves,
      alreadyIn,
      target,
      errors,
      warnings,
      ignoredHeaders: sheet.ignoredHeaders,
    },
  };
}

export async function previewStudentImportAction(
  schoolId: string,
  formData: FormData,
): Promise<ImportPreviewResult> {
  const result = await checkFile(schoolId, formData);

  if (!result.ok) {
    return result;
  }

  const { checked } = result;
  const { target } = checked;

  const importing = [
    ...checked.students.map((student) => ({ ...student, registeredAs: null as string | null })),
    ...checked.moves.map((move) => ({ row: move.row, data: move.data, registeredAs: move.studentNumber })),
  ].sort((a, b) => a.row - b.row);

  const after = target ? target.enrolled + checked.students.length + checked.moves.length : 0;

  return {
    ok: true,
    sheetName: checked.sheetName,
    total: checked.total,
    valid: importing.length,
    errors: checked.errors.slice(0, ISSUE_LIMIT),
    errorCount: checked.errors.length,
    warnings: checked.warnings.slice(0, ISSUE_LIMIT),
    warningCount: checked.warnings.length,
    // Shaped for the preview table only — no raw rows cross to the client.
    sample: importing.slice(0, SAMPLE_SIZE).map(({ row, data, registeredAs }) => ({
      row,
      name: data.name,
      gender: data.gender ? GENDER_LABELS[data.gender] : "—",
      dateOfBirth: data.dateOfBirth ? formatDate(data.dateOfBirth as Date) : "—",
      parent1Phone: data.parent1Phone ?? null,
      registeredAs,
    })),
    ignoredHeaders: checked.ignoredHeaders,
    target: target
      ? {
          className: target.name,
          toRegister: checked.students.length,
          toMove: checked.moves.length,
          alreadyIn: checked.alreadyIn,
          capacityNote:
            after > target.capacity
              ? `${target.name} will have ${after} students, over its capacity of ${target.capacity}.`
              : null,
        }
      : null,
  };
}

export async function commitStudentImportAction(
  schoolId: string,
  formData: FormData,
): Promise<ImportCommitResult> {
  const result = await checkFile(schoolId, formData);

  if (!result.ok) {
    return result;
  }

  const { school, students, moves, target, errors } = result.checked;

  if (errors.length > 0) {
    return {
      ok: false,
      error: `${errors.length} ${errors.length === 1 ? "row needs" : "rows need"} fixing before anything can be imported. Nothing was imported.`,
    };
  }

  const stem = await studentNumberStem(school.id);

  if (target) {
    const written = await importStudentsIntoClass(prisma, school.id, stem, {
      classId: target.id,
      academicYearId: target.academicYearId,
      newStudents: students.map((student) => student.data),
      existingStudentIds: moves.map((move) => move.studentId),
    });

    if (!written.ok) {
      return written;
    }

    revalidatePath(`/schools/${school.id}/students`, "layout");

    return written;
  }

  const written = await registerImportedStudents(
    prisma,
    school.id,
    stem,
    students.map((student) => student.data),
  );

  if (!written.ok) {
    return written;
  }

  revalidatePath(`/schools/${school.id}/students`);
  revalidatePath(`/schools/${school.id}/students/list`);

  return { ...written, moved: 0 };
}
