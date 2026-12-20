import { fmtDateTime } from "../../lib/format";
import { useFrame } from "../../school/frame";
import { confirmAction } from "../../ui/forms";
import { Body, Downloads, Empty, Row, Section, ViewScreen } from "../../ui/kit";

type Who = { name: string } | null;
type Data = {
  students: { id: string; name: string; studentNumber: string; deletedAt: string; deletedBy: Who }[];
  staff: { id: string; name: string; staffNumber: string | null; deletedAt: string; deletedBy: Who }[];
  records: {
    id: string;
    occurredAt: string;
    pointsDeducted: number;
    deletedAt: string;
    deletedBy: Who;
    violation: { name: string };
    term: { name: string; academicYear: { name: string } };
    student: { name: string; studentNumber: string; deletedAt: string | null };
  }[];
};

function by(deletedAt: string, who: Who) {
  return `Deleted ${fmtDateTime(deletedAt)}${who ? ` by ${who.name}` : ""}`;
}

/** What was deleted in this school (System Monitors only), with Restore. */
export default function Deleted() {
  const { area } = useFrame();

  return (
    <ViewScreen<Data> area={area} view="deleted" title="Deleted">
      {(data, reload) => {
        const restore = (title: string, action: string, args: Record<string, string>) =>
          confirmAction(area, { title, message: "It comes back as it was when it was deleted.", confirm: "Restore", action, args, onDone: reload });

        return (
          <>
            <Body muted>Only System Monitors see and restore deleted records.</Body>
            <Section title="Students">
              {data.students.length === 0 ? <Empty title="No deleted students" /> : null}
              {data.students.map((s) => (
                <Row key={s.id} title={s.name} lines={[s.studentNumber, by(s.deletedAt, s.deletedBy)]} onPress={() => restore(`Restore ${s.name}?`, "students.restore", { studentId: s.id })} />
              ))}
            </Section>
            <Section title="Staff">
              {data.staff.length === 0 ? <Empty title="No deleted staff" /> : null}
              {data.staff.map((s) => (
                <Row key={s.id} title={s.name} lines={[s.staffNumber ?? "", by(s.deletedAt, s.deletedBy)]} onPress={() => restore(`Restore ${s.name}?`, "staff.restore", { staffMemberId: s.id })} />
              ))}
            </Section>
            <Section title="Discipline records">
              {data.records.length === 0 ? <Empty title="No deleted records" /> : null}
              {data.records.map((r) => (
                <Row
                  key={r.id}
                  title={`${r.student.name}: ${r.violation.name}`}
                  lines={[`${r.pointsDeducted} points · ${r.term.name}, ${r.term.academicYear.name}`, by(r.deletedAt, r.deletedBy), r.student.deletedAt ? "The student is deleted too; restore them first." : null]}
                  onPress={r.student.deletedAt ? undefined : () => restore("Restore this record?", "discipline.restoreRecord", { recordId: r.id })}
                />
              ))}
            </Section>
            <Downloads area={area} pdf="deleted/export?format=pdf" excel="deleted/export" />
          </>
        );
      }}
    </ViewScreen>
  );
}
