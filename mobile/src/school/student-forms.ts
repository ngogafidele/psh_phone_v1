import { isoDay } from "../lib/format";
import type { FieldSpec, Values } from "../ui/forms";
import type { Frame } from "./frame";
import { optionsFrom } from "./options";

/** The website's student form (lib/schemas/students.ts): only the name is required. */
export function studentFields(frame: Frame | null): FieldSpec[] {
  return [
    { name: "name", label: "Full name", kind: "text" },
    { name: "gender", label: "Gender", kind: "select", options: optionsFrom(frame, "gender"), allowEmpty: "Not given" },
    { name: "dateOfBirth", label: "Date of birth", kind: "date" },
    { name: "admissionDate", label: "Admission date", kind: "date", hint: "Left blank, today is used." },
    // Expelled is set only by a discipline decision, never chosen here.
    { name: "status", label: "Status", kind: "select", options: optionsFrom(frame, "studentStatus", ["EXPELLED"]) },
    { name: "parent1Name", label: "Parent 1 name", kind: "text" },
    { name: "parent1Phone", label: "Parent 1 phone", kind: "phone", hint: "The number the school texts and calls." },
    { name: "parent2Name", label: "Parent 2 name", kind: "text" },
    { name: "parent2Phone", label: "Parent 2 phone", kind: "phone" },
    { name: "phone", label: "Student phone", kind: "phone" },
    { name: "email", label: "Student email", kind: "email" },
    { name: "district", label: "District", kind: "text" },
    { name: "sector", label: "Sector", kind: "text" },
    { name: "cell", label: "Cell", kind: "text" },
    { name: "village", label: "Village", kind: "text" },
  ];
}

type StudentRow = {
  name: string;
  gender: string | null;
  dateOfBirth: string | null;
  admissionDate: string | null;
  status: string;
  phone: string | null;
  email: string | null;
  parent1Name: string | null;
  parent1Phone: string | null;
  parent2Name: string | null;
  parent2Phone: string | null;
  district: string | null;
  sector: string | null;
  cell: string | null;
  village: string | null;
};

export function studentValues(student: StudentRow): Values {
  return {
    name: student.name,
    gender: student.gender ?? "",
    dateOfBirth: isoDay(student.dateOfBirth),
    admissionDate: isoDay(student.admissionDate),
    status: student.status === "EXPELLED" ? "ACTIVE" : student.status,
    phone: student.phone ?? "",
    email: student.email ?? "",
    parent1Name: student.parent1Name ?? "",
    parent1Phone: student.parent1Phone ?? "",
    parent2Name: student.parent2Name ?? "",
    parent2Phone: student.parent2Phone ?? "",
    district: student.district ?? "",
    sector: student.sector ?? "",
    cell: student.cell ?? "",
    village: student.village ?? "",
  };
}

/** The website's class form. */
export function classFields(
  frame: Frame | null,
  options: { levels: string[]; academicYears: { id: string; name: string }[]; trades?: { id: string; name: string }[] },
): FieldSpec[] {
  const w = frame?.wording;

  return [
    { name: "name", label: `${w?.Class ?? "Class"} name`, kind: "text", placeholder: "e.g. Senior 1 A" },
    { name: "level", label: w?.Level ?? "Level", kind: "select", options: options.levels.map((level) => ({ value: level, label: level })) },
    {
      name: "academicYearId",
      label: "Academic year",
      kind: "select",
      options: options.academicYears.map((year) => ({ value: year.id, label: year.name })),
    },
    { name: "capacity", label: "Places", kind: "number" },
    ...(options.trades
      ? [
          {
            name: "tradeId",
            label: "Trade",
            kind: "select" as const,
            options: options.trades.map((trade) => ({ value: trade.id, label: trade.name })),
            allowEmpty: "No trade",
          },
        ]
      : []),
  ];
}
