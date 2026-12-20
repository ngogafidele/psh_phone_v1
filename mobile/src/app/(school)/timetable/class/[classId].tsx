import { useLocalSearchParams } from "expo-router";

import { fmtMinute, WEEKDAY_NAMES } from "../../../../lib/format";
import { useFrame } from "../../../../school/frame";
import { Button, Notice } from "../../../../ui/components";
import { confirmAction, FormModal, useForms } from "../../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../../ui/kit";

type Lesson = {
  id: string;
  weekday: number;
  period: number;
  startMinute: number;
  endMinute: number;
  version: string;
  subject: { id: string; name: string; code: string | null; isActive: boolean };
  teacher: { id: string; name: string; left: boolean; onLeave: boolean } | null;
};
type Cell = { kind: "period"; number: number; start: number; end: number } | { kind: "break"; name: string } | { kind: "none" } | null;
type Data = {
  class: { id: string; name: string; level: string; academicYearName: string };
  section: { key: string; label: string };
  isCurrentYear: boolean;
  plan: object | null;
  lessons: Lesson[];
  subjects: { id: string; name: string; code: string | null; isActive: boolean; periodsPerWeek: number | null; levelTeacherId: string | null }[];
  teachers: { id: string; name: string; position: string; eligible: boolean }[];
  postsBySubject: Record<string, string[]>;
  bookings: { staffMemberId: string; weekday: number; startMinute: number; endMinute: number; className: string }[];
  grid: { days: number[]; rows: { key: number; kind: string; label: string; time: string; cells: Cell[] }[] } | null;
  canEdit: boolean;
};

/** One class's week. Who arranges lessons taps a period to set or clear its lesson. */
export default function ClassTimetable() {
  const { classId } = useLocalSearchParams<{ classId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="timetable.class" query={{ classId }} title={(data) => data.class.name}>
      {(data, reload) => {
        if (!data.grid) {
          return <Empty title="No bell schedule yet">{`${data.section?.label ?? "This section"}'s bell schedule is set first, on the Timetable page.`}</Empty>;
        }

        const grid = data.grid;

        function busyElsewhere(teacherId: string, weekday: number, start: number, end: number) {
          return data.bookings.find((b) => b.staffMemberId === teacherId && b.weekday === weekday && b.startMinute < end && start < b.endMinute) ?? null;
        }

        function openPeriod(weekday: number, cell: { number: number; start: number; end: number }) {
          const lesson = data.lessons.find((each) => each.weekday === weekday && each.period === cell.number) ?? null;
          const where = `${WEEKDAY_NAMES[weekday]}, period ${cell.number} (${fmtMinute(cell.start)})`;

          forms.open({
            title: lesson ? `Change ${where}` : `Lesson for ${where}`,
            action: "timetable.saveLesson",
            fields: [
              {
                name: "subjectId",
                label: w?.Subject ?? "Subject",
                kind: "select",
                options: data.subjects
                  .filter((subject) => subject.isActive || subject.id === lesson?.subject.id)
                  .map((subject) => ({
                    value: subject.id,
                    label: `${subject.name}${subject.code ? ` (${subject.code})` : ""}`,
                    hint: subject.periodsPerWeek ? `${data.lessons.filter((l) => l.subject.id === subject.id).length} of ${subject.periodsPerWeek} periods placed` : undefined,
                  })),
              },
              {
                name: "staffMemberId",
                label: "Teacher",
                kind: "select",
                options: [
                  { value: "", label: "Whoever is posted to it" },
                  ...data.teachers
                    .filter((teacher) => teacher.eligible || teacher.id === lesson?.teacher?.id)
                    .map((teacher) => {
                      const clash = busyElsewhere(teacher.id, weekday, cell.start, cell.end);
                      return { value: teacher.id, label: teacher.name, hint: clash ? `Busy: ${clash.className} then` : teacher.position };
                    }),
                ],
              },
            ],
            initial: { subjectId: lesson?.subject.id ?? "", staffMemberId: lesson?.teacher?.id ?? "" },
            intro: lesson ? (
              <>
                <Notice tone="info">
                  Now: {lesson.subject.name}
                  {lesson.teacher ? ` with ${lesson.teacher.name}` : ""}. Leave the teacher empty to use whoever is posted to the {w?.subject ?? "subject"} here.
                </Notice>
                <Button
                  label="Clear this period"
                  variant="danger"
                  onPress={() => {
                    forms.close();
                    removeLesson(lesson);
                  }}
                />
              </>
            ) : (
              <Body muted>Leave the teacher empty to use whoever is posted to that {w?.subject ?? "subject"} in this {w?.class ?? "class"}.</Body>
            ),
            prepare: (values) => {
              const subjectId = String(values.subjectId ?? "");
              const chosen = String(values.staffMemberId ?? "");
              const posted = data.postsBySubject[subjectId]?.[0] ?? data.subjects.find((s) => s.id === subjectId)?.levelTeacherId ?? "";

              return {
                args: {
                  classId,
                  input: { weekday, period: cell.number, subjectId, staffMemberId: chosen || posted || null, version: lesson?.version ?? null },
                },
              };
            },
            submitLabel: "Save lesson",
            success: "Lesson saved.",
            onDone: reload,
          });
        }

        function removeLesson(lesson: Lesson) {
          confirmAction(area, {
            title: `Clear ${WEEKDAY_NAMES[lesson.weekday]}, period ${lesson.period}?`,
            message: `${lesson.subject.name} leaves this period.`,
            confirm: "Clear",
            danger: true,
            action: "timetable.removeLesson",
            args: { classId, weekday: lesson.weekday, period: lesson.period, version: lesson.version },
            onDone: reload,
          });
        }

        return (
          <>
            <Body muted>
              {data.class.level} · {data.section.label} bell schedule · {data.class.academicYearName}
            </Body>
            {!data.isCurrentYear ? <Notice tone="info">This is an earlier year's timetable. It can no longer be changed.</Notice> : null}
            {data.canEdit ? <Body muted>Tap a period to set, change or clear its lesson.</Body> : null}
            {grid.days.map((weekday, dayIndex) => (
              <Section key={weekday} title={WEEKDAY_NAMES[weekday] ?? ""}>
                {grid.rows.map((row) => {
                  const cell = row.cells[dayIndex];
                  if (!cell || cell.kind === "none") return null;

                  if (cell.kind === "break") {
                    return <Row key={row.key} muted title={cell.name} lines={[row.time]} />;
                  }

                  const lesson = data.lessons.find((each) => each.weekday === weekday && each.period === cell.number);

                  return (
                    <Row
                      key={row.key}
                      title={lesson ? lesson.subject.name : `Period ${cell.number}`}
                      lines={[
                        `${fmtMinute(cell.start)}–${fmtMinute(cell.end)}`,
                        lesson ? (lesson.teacher ? lesson.teacher.name : "No teacher") : "Free",
                      ]}
                      right={
                        lesson?.teacher?.onLeave ? <Badge tone="warning">On leave</Badge> : lesson?.teacher?.left ? <Badge tone="danger">Has left</Badge> : undefined
                      }
                      onPress={data.canEdit ? () => openPeriod(weekday, cell) : undefined}
                    />
                  );
                })}
              </Section>
            ))}
            <Downloads area={area} pdf={`timetable/classes/${data.class.id}/export?format=pdf`} excel={`timetable/classes/${data.class.id}/export`} />
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
