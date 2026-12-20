import { useState } from "react";
import { View } from "react-native";

import { Field } from "../ui/components";
import { Select } from "../ui/forms";
import type { Tone } from "../ui/kit";
import { space } from "../ui/theme";
import { useFrame } from "./frame";
import { optionsFrom } from "./options";

export type RosterStudent = {
  id: string;
  name: string;
  studentNumber: string;
  status: string;
  gender: string | null;
  className?: string | null;
  parent1Phone: string | null;
};

export function statusTone(status: string): Tone {
  return status === "ACTIVE" ? "success" : status === "EXPELLED" ? "danger" : "neutral";
}

/** Search, filter and sort a roster, as the website's roster controls. */
export function RosterFilters({
  value,
  onChange,
}: {
  value: { q: string; gender: string; status: string; sort: string; direction: string };
  onChange: (next: { q: string; gender: string; status: string; sort: string; direction: string }) => void;
}) {
  const { frame } = useFrame();
  const [q, setQ] = useState(value.q);

  return (
    <View style={{ gap: space.sm }}>
      <Field
        label="Search by name or student ID"
        value={q}
        onChangeText={setQ}
        returnKeyType="search"
        onSubmitEditing={() => onChange({ ...value, q })}
        onBlur={() => q !== value.q && onChange({ ...value, q })}
      />
      <Select label="Gender" value={value.gender} allowEmpty="Any gender" options={optionsFrom(frame, "gender")} onChange={(gender) => onChange({ ...value, gender })} />
      <Select label="Status" value={value.status} allowEmpty="Any status" options={optionsFrom(frame, "studentStatus")} onChange={(status) => onChange({ ...value, status })} />
      <Select
        label="Sort by"
        value={`${value.sort}:${value.direction}`}
        options={[
          { value: "name:asc", label: "Name, A to Z" },
          { value: "name:desc", label: "Name, Z to A" },
          { value: "studentNumber:asc", label: "Student ID" },
          { value: "dateOfBirth:asc", label: "Oldest first" },
          { value: "dateOfBirth:desc", label: "Youngest first" },
        ]}
        onChange={(next) => {
          const [sort, direction] = next.split(":");
          onChange({ ...value, sort: sort!, direction: direction! });
        }}
      />
    </View>
  );
}

export function rosterQuery(filters: { q: string; gender: string; status: string; sort: string; direction: string }) {
  return new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value !== "" && !(value === "name") && !(value === "asc")) as [string, string][],
  ).toString();
}

