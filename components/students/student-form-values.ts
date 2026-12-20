import type { StudentFormValues } from "@/components/students/student-form-fields";

// Not in the dialog's module: that one is "use client", and a Server Component
// cannot call a function exported from it — only render its components.

/** A student row, as the form wants it. */
export function studentFormValues(student: {
  name: string;
  // Null when never given; the form shows it blank.
  gender: StudentFormValues["gender"] | null;
  dateOfBirth: Date | null;
  admissionDate: Date;
  status: StudentFormValues["status"];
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
}): StudentFormValues {
  // Stored at UTC midnight, so the UTC calendar date is the one that was entered.
  const day = (date: Date) => date.toISOString().slice(0, 10);

  return {
    name: student.name,
    gender: student.gender ?? "",
    dateOfBirth: student.dateOfBirth ? day(student.dateOfBirth) : "",
    admissionDate: day(student.admissionDate),
    status: student.status,
    phone: student.phone,
    email: student.email,
    parent1Name: student.parent1Name,
    parent1Phone: student.parent1Phone,
    parent2Name: student.parent2Name,
    parent2Phone: student.parent2Phone,
    district: student.district,
    sector: student.sector,
    cell: student.cell,
    village: student.village,
  };
}
