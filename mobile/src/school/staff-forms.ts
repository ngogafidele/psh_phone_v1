import { isoDay } from "../lib/format";
import type { FieldSpec, Values } from "../ui/forms";
import type { Frame } from "./frame";
import { optionsFrom } from "./options";

/** The website's staff details (lib/schemas/staff.ts). */
export function staffFields(frame: Frame | null, editing: boolean): FieldSpec[] {
  return [
    { name: "name", label: "Full name", kind: "text" },
    { name: "gender", label: "Gender", kind: "select", options: optionsFrom(frame, "gender") },
    { name: "dateOfBirth", label: "Date of birth", kind: "date" },
    { name: "phone", label: "Phone", kind: "phone" },
    { name: "email", label: "Email", kind: "email" },
    { name: "position", label: "Position", kind: "select", options: optionsFrom(frame, "position") },
    { name: "positionOther", label: "Position, if Other", kind: "text" },
    { name: "employmentType", label: "Employment", kind: "select", options: optionsFrom(frame, "employmentType") },
    { name: "department", label: "Department", kind: "text" },
    { name: "qualification", label: "Qualification", kind: "text" },
    { name: "hireDate", label: "Hire date", kind: "date" },
    ...(editing
      ? [
          { name: "status", label: "Status", kind: "select" as const, options: optionsFrom(frame, "staffStatus") },
          { name: "endDate", label: "Day they left", kind: "date" as const, hint: "Only for someone who has left." },
        ]
      : [
          {
            name: "createLogin",
            label: "Give them a login",
            kind: "toggle" as const,
            hint: "A setup link goes to their email, or by SMS to their phone, so they choose their own password.",
          },
        ]),
  ];
}

export type StaffRow = {
  name: string;
  gender: string;
  dateOfBirth: string | null;
  phone: string | null;
  email: string | null;
  position: string;
  positionOther: string | null;
  employmentType: string;
  department: string | null;
  qualification: string | null;
  hireDate: string;
  status: string;
  endDate: string | null;
};

export function staffValues(member: StaffRow): Values {
  return {
    name: member.name,
    gender: member.gender,
    dateOfBirth: isoDay(member.dateOfBirth),
    phone: member.phone ?? "",
    email: member.email ?? "",
    position: member.position,
    positionOther: member.positionOther ?? "",
    employmentType: member.employmentType,
    department: member.department ?? "",
    qualification: member.qualification ?? "",
    hireDate: isoDay(member.hireDate),
    status: member.status,
    endDate: isoDay(member.endDate),
  };
}
