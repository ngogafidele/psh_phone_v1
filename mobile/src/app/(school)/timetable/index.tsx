import { fmtDay, fmtMinute, fmtNumber, plural, WEEKDAY_NAMES } from "../../../lib/format";
import { useFrame } from "../../../school/frame";
import { Notice } from "../../../ui/components";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../ui/kit";

type Day = { startMinute: number; periods: number; breaks: { name: string; afterPeriod: number; minutes: number }[] };
type Data = {
  academicYear: { id: string; name: string } | null;
  sections: { key: string; label: string; saved: { periodMinutes: number } | null; patterns: { weekdays: number[]; day: Day; usual: boolean }[] }[];
  classes: { id: string; name: string; level: string; lessons: number }[];
  teachers: { id: string; name: string; position: string; lessons: number; minutes: number }[];
  cover: {
    today: { id: string; startMinute: number; endMinute: number; className: string; subjectName: string; teacher: { name: string } }[];
    coming: { key: string; teacher: { id: string; name: string }; startDate: string | null; endDate: string | null; lessons: number; awayToday: boolean }[];
  } | null;
  coverDays: number;
  canEdit: boolean;
  canEditBellSchedule: boolean;
  ownStaffMemberId: string | null;
};

function days(weekdays: number[]) {
  return weekdays.map((day) => WEEKDAY_NAMES[day]?.slice(0, 3)).join(", ");
}

/** The timetable: each section's bell schedule, every class's and teacher's week, and leave that needs cover. */
export default function TimetableHome() {
  const { frame, area } = useFrame();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="timetable.overview" title="Timetable">
      {(data) => {
        if (!data.academicYear) return <Empty title="No academic year yet">An administrator starts the year in Settings.</Empty>;

        return (
          <>
            {data.ownStaffMemberId ? <Row title="My timetable" lines={["Your lessons this week"]} href={`/timetable/teacher/${data.ownStaffMemberId}`} /> : null}

            {data.cover && (data.cover.today.length > 0 || data.cover.coming.length > 0) ? (
              <Section title="Cover needed" sub={`Teachers away today and in the next ${data.coverDays} days.`}>
                {data.cover.today.map((lesson) => (
                  <Row key={lesson.id} title={`${fmtMinute(lesson.startMinute)} ${lesson.className}`} lines={[`${lesson.subjectName} · ${lesson.teacher.name} is away`]} right={<Badge tone="warning">Today</Badge>} />
                ))}
                {data.cover.coming.map((leave) => (
                  <Row
                    key={leave.key}
                    title={leave.teacher.name}
                    lines={[leave.startDate ? `${fmtDay(leave.startDate)} to ${fmtDay(leave.endDate)}` : "Marked on leave", `${plural(leave.lessons, "lesson", "lessons")} to cover`]}
                    right={leave.awayToday ? <Badge tone="warning">Away today</Badge> : undefined}
                    href={`/timetable/teacher/${leave.teacher.id}`}
                  />
                ))}
              </Section>
            ) : null}

            <Section title="Bell schedules" sub={`Academic year ${data.academicYear.name}`}>
              {data.sections.map((section) => (
                <Row
                  key={section.key}
                  title={section.label}
                  lines={
                    section.saved
                      ? section.patterns.map(
                          (pattern) =>
                            `${days(pattern.weekdays)}: from ${fmtMinute(pattern.day.startMinute)}, ${pattern.day.periods} periods of ${section.saved!.periodMinutes} min${pattern.day.breaks.length ? `, ${pattern.day.breaks.map((b) => b.name).join(" and ")}` : ""}`,
                        )
                      : ["Not set yet. Lessons can be added once it is."]
                  }
                  right={section.saved ? undefined : <Badge tone="warning">Not set</Badge>}
                  href={data.canEditBellSchedule ? `/timetable/bell/${section.key}` : undefined}
                />
              ))}
            </Section>

            <Section title={w?.Classes ?? "Classes"}>
              {data.classes.length === 0 ? <Body muted>No {w?.classes ?? "classes"} this year.</Body> : null}
              {data.classes.map((entry) => (
                <Row key={entry.id} title={entry.name} lines={[`${entry.level} · ${plural(entry.lessons, "lesson", "lessons")} a week`]} href={`/timetable/class/${entry.id}`} />
              ))}
            </Section>
            <Downloads area={area} pdf="timetable/classes/export?format=pdf" excel="timetable/classes/export" label="Every class" />

            <Section title="Teachers">
              {data.teachers.map((teacher) => (
                <Row
                  key={teacher.id}
                  title={teacher.name}
                  lines={[`${teacher.position} · ${plural(teacher.lessons, "lesson", "lessons")}, ${fmtNumber(Math.round(teacher.minutes / 6) / 10)} hours a week`]}
                  href={`/timetable/teacher/${teacher.id}`}
                />
              ))}
            </Section>
            <Downloads area={area} pdf="timetable/teachers/export?format=pdf" excel="timetable/teachers/export" label="Every teacher" />
            {!data.canEdit ? <Notice tone="info">The Director of Studies and administrators arrange lessons.</Notice> : null}
          </>
        );
      }}
    </ViewScreen>
  );
}
