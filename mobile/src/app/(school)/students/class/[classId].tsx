import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { fmtDate, fmtNumber } from "../../../../lib/format";
import { label, useFrame } from "../../../../school/frame";
import { rosterQuery, RosterFilters, statusTone, type RosterStudent } from "../../../../school/roster";
import { classFields } from "../../../../school/student-forms";
import { Button, Notice } from "../../../../ui/components";
import { beginTypedDelete, confirmAction, FormModal, useForms } from "../../../../ui/forms";
import { Badge, Downloads, Empty, Inline, Pager, Row, Section, ViewScreen } from "../../../../ui/kit";

type Data = {
  physicalClass: {
    id: string;
    name: string;
    level: string;
    capacity: number;
    academicYearId: string;
    section: string | null;
    trade: { id: string; name: string } | null;
    academicYear: { name: string };
  };
  roster: { students: RosterStudent[]; total: number; page: number; pageCount: number };
  existingStudents: { id: string; studentNumber: string; name: string; currentClass: string | null }[];
  academicYears: { id: string; name: string }[];
  trades?: { id: string; name: string }[];
  levels: string[];
  expelled: { id: string; name: string; studentNumber: string; expelledAt: string; decision: string }[];
  full: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canImport: boolean;
  canUndoExpulsion: boolean;
};

/** One physical class: its roster, enrolling and dropping students, editing and deleting it. */
export default function ClassScreen() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const [filters, setFilters] = useState({ q: "", gender: "", status: "", sort: "name", direction: "asc" });
  const [page, setPage] = useState(1);
  const w = frame?.wording;
  const download = rosterQuery(filters);
  const filtered = Boolean(filters.q || filters.gender || filters.status);

  return (
    <ViewScreen<Data> area={area} view="students.class" query={{ classId, ...filters, page }} title={(data) => data.physicalClass.name}>
      {(data, reload) => {
        const c = data.physicalClass;
        const enrol = () =>
          forms.open({
            title: `Enrol a student in ${c.name}`,
            action: "students.enrollExisting",
            args: { classId: c.id },
            intro: data.full ? (
              <Notice tone="warning">
                {c.name} is full ({fmtNumber(data.roster.total)} of {fmtNumber(c.capacity)} places).
              </Notice>
            ) : (
              <Notice tone="info">Choose a student already registered at this school. New students are registered on the students list.</Notice>
            ),
            fields: [
              {
                name: "studentId",
                label: "Student",
                kind: "select",
                options: data.existingStudents.map((student) => ({
                  value: student.id,
                  label: `${student.name} · ${student.studentNumber}`,
                  hint: student.currentClass ? `Now in ${student.currentClass}` : `Not in ${w?.aClass ?? "a class"}`,
                })),
              },
            ],
            submitLabel: "Enrol",
            success: "Enrolled.",
            onDone: reload,
          });

        return (
          <>
            <Notice tone={data.full ? "warning" : "info"}>
              {c.level} · {c.academicYear.name} ·{" "}
              {filtered ? `${fmtNumber(data.roster.total)} match` : `${fmtNumber(data.roster.total)} of ${fmtNumber(c.capacity)} places filled`}
              {data.full ? " · Full" : ""}
              {c.section ? ` · ${label(frame, "section", c.section)}` : ""}
            </Notice>
            <Inline>
              <Button label="Enrol a student" onPress={enrol} />
              {data.canEdit ? (
                <Button
                  label={`Edit ${w?.class ?? "class"}`}
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: `Edit ${c.name}`,
                      action: "students.updateClass",
                      fields: classFields(frame, data),
                      initial: {
                        classId: c.id,
                        name: c.name,
                        level: c.level,
                        academicYearId: c.academicYearId,
                        capacity: String(c.capacity),
                        tradeId: c.trade?.id ?? "",
                      },
                      success: "Saved.",
                      onDone: reload,
                    })
                  }
                />
              ) : null}
              {data.canImport ? (
                <Button label="Import from Excel" variant="secondary" onPress={() => router.push(`/students/import?classId=${c.id}&className=${encodeURIComponent(c.name)}`)} />
              ) : null}
              {data.canDelete ? (
                <Button
                  label={`Delete ${w?.class ?? "class"}`}
                  variant="danger"
                  onPress={() =>
                    beginTypedDelete(area, {
                      action: "students.deleteClass",
                      fields: { classId: c.id },
                      nameOf: (confirm) => String(confirm.className ?? c.name),
                      title: `Delete ${c.name}?`,
                      open: forms.open,
                      success: `${c.name} deleted.`,
                      onDone: () => router.back(),
                    })
                  }
                />
              ) : null}
            </Inline>

            <RosterFilters
              value={filters}
              onChange={(next) => {
                setFilters(next);
                setPage(1);
              }}
            />

            {data.roster.students.length === 0 ? (
              <Empty title={filtered ? "No students match those filters" : `No students in this ${w?.class ?? "class"} yet`}>
                {filtered
                  ? `Try a different search term, or clear the filters to see the whole ${w?.class ?? "class"}.`
                  : "Enrol a student who is already registered at this school."}
              </Empty>
            ) : (
              data.roster.students.map((student) => (
                <Row
                  key={student.id}
                  title={student.name}
                  lines={[student.studentNumber]}
                  right={student.status !== "ACTIVE" ? <Badge tone={statusTone(student.status)}>{label(frame, "studentStatus", student.status)}</Badge> : undefined}
                  onPress={() =>
                    router.push(`/students/profile/${student.id}`)
                  }
                />
              ))
            )}
            <Pager page={data.roster.page} pageCount={data.roster.pageCount} onPage={setPage} />

            {data.roster.students.length > 0 ? (
              <Section title={`Take a student out of ${c.name}`} sub="Ends their enrolment here; the student stays registered.">
                {data.roster.students.map((student) => (
                  <Row
                    key={student.id}
                    title={`Drop ${student.name}`}
                    onPress={() =>
                      confirmAction(area, {
                        title: `Drop ${student.name} from ${c.name}?`,
                        message: `Their enrolment in ${c.name} ends today. They stay registered at the school and can be enrolled again.`,
                        confirm: "Drop",
                        danger: true,
                        action: "students.drop",
                        args: { classId: c.id },
                        fields: { studentId: student.id },
                        success: `${student.name} dropped from ${c.name}.`,
                        onDone: reload,
                      })
                    }
                  />
                ))}
              </Section>
            ) : null}

            {data.roster.total > 0 ? (
              <Downloads
                area={area}
                pdf={`students/classes/${c.id}/download${download ? `?${download}` : ""}`}
                excel={`students/classes/${c.id}/export${download ? `?${download}` : ""}`}
              />
            ) : null}

            {data.expelled.length > 0 ? (
              <Section
                title={`Expelled from ${c.name}`}
                sub={`No longer enrolled: they take no place in the ${w?.class ?? "class"} and are left out of its counts and filters. Their records stay.`}
              >
                {data.expelled.map((student) => (
                  <Row
                    key={student.id}
                    title={student.name}
                    lines={[student.studentNumber, `${student.decision} on ${fmtDate(student.expelledAt)}`]}
                    href={`/students/profile/${student.id}`}
                    right={
                      data.canUndoExpulsion ? (
                        <Button
                          label="Undo"
                          variant="secondary"
                          onPress={() =>
                            confirmAction(area, {
                              title: `Undo ${student.name}'s expulsion?`,
                              message: "Their status goes back to what it was before the expulsion. The decision is kept in their discipline history.",
                              confirm: "Undo expulsion",
                              action: "discipline.undoExpulsion",
                              args: { studentId: student.id },
                              onDone: reload,
                            })
                          }
                        />
                      ) : undefined
                    }
                  />
                ))}
              </Section>
            ) : null}
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
