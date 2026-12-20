import { router } from "expo-router";
import { useState } from "react";

import { fmtNumber } from "../../../lib/format";
import { label, useFrame } from "../../../school/frame";
import { rosterQuery, RosterFilters, statusTone, type RosterStudent } from "../../../school/roster";
import { studentFields } from "../../../school/student-forms";
import { Button } from "../../../ui/components";
import { FormModal, useForms } from "../../../ui/forms";
import { Badge, Downloads, Empty, Inline, Pager, Row, ViewScreen } from "../../../ui/kit";

type Data = {
  roster: { students: RosterStudent[]; total: number; page: number; pageCount: number };
  suggestedNumber: string;
  canEdit: boolean;
  canCall: boolean;
  canImport: boolean;
};

/** Every student registered at the school, enrolled or not. */
export default function StudentsList() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const [filters, setFilters] = useState({ q: "", gender: "", status: "", sort: "name", direction: "asc" });
  const [page, setPage] = useState(1);
  const w = frame?.wording;
  const download = rosterQuery(filters);

  return (
    <ViewScreen<Data> area={area} view="students.list" query={{ ...filters, page }} title="Students list">
      {(data, reload) => (
        <>
          <Inline>
            <Button
              label="Register a student"
              onPress={() =>
                forms.open({
                  title: "Register a student",
                  action: "students.createStudent",
                  fields: studentFields(frame),
                  initial: { status: "ACTIVE" },
                  intro: undefined,
                  submitLabel: "Register student",
                  success: `Registered. The next student ID was ${data.suggestedNumber}.`,
                  onDone: reload,
                })
              }
            />
            {data.canImport ? <Button label="Import from Excel" variant="secondary" onPress={() => router.push("/students/import")} /> : null}
          </Inline>
          <RosterFilters
            value={filters}
            onChange={(next) => {
              setFilters(next);
              setPage(1);
            }}
          />
          <Body total={data.roster.total} filtered={Boolean(filters.q || filters.gender || filters.status)} />
          {data.roster.students.length === 0 ? (
            <Empty title={filters.q || filters.gender || filters.status ? "No students match those filters" : "No students yet"}>
              {filters.q || filters.gender || filters.status
                ? "Try a different search term, or clear the filters to see every student."
                : `Register the school's first student. They can be placed in ${w?.aClass ?? "a class"} afterwards.`}
            </Empty>
          ) : (
            data.roster.students.map((student) => (
              <Row
                key={student.id}
                title={student.name}
                lines={[
                  `${student.studentNumber} · ${student.className ?? `Not in ${w?.aClass ?? "a class"}`}`,
                  student.gender ? label(frame, "gender", student.gender) : null,
                ]}
                right={student.status !== "ACTIVE" ? <Badge tone={statusTone(student.status)}>{label(frame, "studentStatus", student.status)}</Badge> : undefined}
                href={`/students/profile/${student.id}`}
              />
            ))
          )}
          <Pager page={data.roster.page} pageCount={data.roster.pageCount} onPage={setPage} />
          {data.roster.total > 0 ? (
            <Downloads
              area={area}
              pdf={`students/list/download${download ? `?${download}` : ""}`}
              excel={`students/list/export${download ? `?${download}` : ""}`}
            />
          ) : null}
          <FormModal area={area} config={forms.config} onClose={forms.close} />
        </>
      )}
    </ViewScreen>
  );
}

function Body({ total, filtered }: { total: number; filtered: boolean }) {
  return <Badge tone="info">{filtered ? `${fmtNumber(total)} match` : `${fmtNumber(total)} in total`}</Badge>;
}
