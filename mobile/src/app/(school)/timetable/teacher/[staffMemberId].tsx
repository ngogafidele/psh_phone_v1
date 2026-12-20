import { useLocalSearchParams } from "expo-router";

import { fmtDay, fmtMinute, fmtNumber, plural, WEEKDAY_NAMES } from "../../../../lib/format";
import { useFrame } from "../../../../school/frame";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../../ui/kit";

type Lesson = { id: string; weekday: number; period: number; startMinute: number; endMinute: number; classId: string; className: string; subjectName: string };
type Data = {
  teacher: { id: string; name: string; position: string; status?: string };
  academicYear: { id: string; name: string } | null;
  lessons: Lesson[];
  isSelf: boolean;
  weeklyMinutes: number;
  leave: { id: string; startDate: string; endDate: string; lessons: number }[];
  seesLeave: boolean;
  onLeaveStatus: string;
};

/** One teacher's week, lesson by lesson, and their coming leave for those who may see it. */
export default function TeacherTimetable() {
  const { staffMemberId } = useLocalSearchParams<{ staffMemberId: string }>();
  const { area } = useFrame();

  return (
    <ViewScreen<Data> area={area} view="timetable.teacher" query={{ staffMemberId }} title={(data) => (data.isSelf ? "My timetable" : data.teacher.name)}>
      {(data) => {
        const weekdays = [...new Set(data.lessons.map((lesson) => lesson.weekday))].sort();

        return (
          <>
            <Body muted>
              {data.teacher.position} · {plural(data.lessons.length, "lesson", "lessons")}, {fmtNumber(Math.round(data.weeklyMinutes / 6) / 10)} hours a week
            </Body>
            {data.teacher.status === data.onLeaveStatus ? <Badge tone="warning">On leave</Badge> : null}
            {data.lessons.length === 0 ? <Empty title="No lessons yet" /> : null}
            {weekdays.map((day) => (
              <Section key={day} title={WEEKDAY_NAMES[day] ?? ""}>
                {data.lessons
                  .filter((lesson) => lesson.weekday === day)
                  .sort((a, b) => a.startMinute - b.startMinute)
                  .map((lesson) => (
                    <Row key={lesson.id} title={`${fmtMinute(lesson.startMinute)}–${fmtMinute(lesson.endMinute)} ${lesson.subjectName}`} lines={[`${lesson.className} · period ${lesson.period}`]} href={`/timetable/class/${lesson.classId}`} />
                  ))}
              </Section>
            ))}
            {data.seesLeave && data.leave.length > 0 ? (
              <Section title="Coming leave">
                {data.leave.map((leave) => (
                  <Row key={leave.id} title={`${fmtDay(leave.startDate)} to ${fmtDay(leave.endDate)}`} lines={[`${plural(leave.lessons, "lesson", "lessons")} to cover`]} />
                ))}
              </Section>
            ) : null}
            <Downloads area={area} pdf={`timetable/teachers/${data.teacher.id}/export?format=pdf`} excel={`timetable/teachers/${data.teacher.id}/export`} />
          </>
        );
      }}
    </ViewScreen>
  );
}
