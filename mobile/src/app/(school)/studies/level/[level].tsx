import { useLocalSearchParams } from "expo-router";

import { fmtNumber } from "../../../../lib/format";
import { useFrame } from "../../../../school/frame";
import { Button } from "../../../../ui/components";
import { beginTypedDelete, confirmAction, FormModal, useForms, type FieldSpec, type Values } from "../../../../ui/forms";
import { Badge, Body, Downloads, Empty, Row, Section, ViewScreen } from "../../../../ui/kit";

type Person = { id: string; name: string };
type Subject = {
  id: string;
  name: string;
  code: string | null;
  maxMarks: number;
  periodsPerWeek: number | null;
  isActive: boolean;
  activeAssignments: number;
  teacher: Person | null;
  tradeTeachers: { trade: Person; teacher: Person }[];
  trade: Person | null;
  kind: "COMPLEMENTARY" | "GENERAL" | "SPECIFIC" | null;
  credits: number | null;
  teacherLines: string[];
};
type Data = {
  level: string;
  slug: string;
  subjects: Subject[];
  canManage: boolean;
  teachers: (Person & { position: string | null })[];
  trades: Person[];
  yearName: string | null;
  moduleKindLabels: Record<string, string>;
};

const TRADE_TEACHER = "tradeTeacher:";

/** One level's subjects (at TVET, modules), as the website's level page lists them. */
export default function LevelSubjects() {
  const { level } = useLocalSearchParams<{ level: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const tvet = frame?.wording.isTvet ?? false;
  const word = tvet ? "module" : (frame?.wording.subject ?? "subject");

  return (
    <ViewScreen<Data> area={area} view="studies.level" query={{ level }} title="Level">
      {(data, reload) => {
        const teacherOptions = [{ value: "", label: "No teacher yet" }, ...data.teachers.map((t) => ({ value: t.id, label: t.name, hint: t.position ?? undefined }))];

        function fieldsFor(subject: Subject | null, kind: string): FieldSpec[] {
          if (!tvet) {
            return [
              { name: "name", label: "Name", kind: "text" },
              { name: "code", label: "Code", kind: "text" },
              { name: "maxMarks", label: "Marks out of", kind: "number" },
              { name: "periodsPerWeek", label: "Periods a week", kind: "number", hint: "Used by the timetable." },
              { name: "teacherId", label: "Teacher", kind: "select", options: teacherOptions },
            ];
          }

          const fields: FieldSpec[] = [
            { name: "name", label: "Module title", kind: "text" },
            { name: "code", label: "Code", kind: "text", hint: "Capital letters and digits, up to 10." },
            {
              name: "kind",
              label: "Kind",
              kind: "select",
              options: Object.entries(data.moduleKindLabels).map(([value, label]) => ({ value, label })),
            },
            { name: "credits", label: "Credits", kind: "number" },
            { name: "periodsPerWeek", label: "Periods a week", kind: "number" },
          ];

          if (kind === "COMPLEMENTARY") {
            fields.push({ name: "teacherId", label: "Teacher for every trade", kind: "select", options: teacherOptions });

            for (const trade of data.trades) {
              fields.push({ name: `${TRADE_TEACHER}${trade.id}`, label: `Teacher for ${trade.name} only`, kind: "select", options: [{ value: "", label: "Same as above" }, ...teacherOptions.slice(1)] });
            }
          } else {
            fields.push(
              { name: "tradeId", label: "Trade", kind: "select", options: data.trades.map((t) => ({ value: t.id, label: t.name })) },
              { name: "teacherId", label: "Teacher", kind: "select", options: teacherOptions },
            );
          }

          return fields;
        }

        function initialFor(subject: Subject): Values {
          const values: Values = {
            name: subject.name,
            code: subject.code ?? "",
            maxMarks: String(subject.maxMarks),
            periodsPerWeek: subject.periodsPerWeek === null ? "" : String(subject.periodsPerWeek),
            teacherId: subject.teacher?.id ?? "",
            kind: subject.kind ?? "",
            credits: subject.credits === null ? "" : String(subject.credits),
            tradeId: subject.trade?.id ?? "",
          };

          for (const row of subject.tradeTeachers) {
            values[`${TRADE_TEACHER}${row.trade.id}`] = row.teacher.id;
          }

          return values;
        }

        function openAdd(kind = "SPECIFIC") {
          forms.open({
            title: `Add ${word}`,
            action: "studies.createSubject",
            args: { level: data.level },
            fields: fieldsFor(null, kind),
            initial: tvet ? { kind, tradeId: data.trades[0]?.id ?? "", teacherId: "" } : { maxMarks: "100", teacherId: "" },
            intro: tvet ? (
              <Button
                label={kind === "COMPLEMENTARY" ? "Make it a trade's own module" : "Make it a complementary module"}
                variant="secondary"
                onPress={() => openAdd(kind === "COMPLEMENTARY" ? "SPECIFIC" : "COMPLEMENTARY")}
              />
            ) : undefined,
            success: `${word[0]!.toUpperCase()}${word.slice(1)} added.`,
            onDone: reload,
          });
        }

        function openEdit(subject: Subject) {
          forms.open({
            title: `Edit ${subject.name}`,
            action: "studies.updateSubject",
            fields: fieldsFor(subject, subject.kind ?? ""),
            initial: initialFor(subject),
            prepare: (values) => ({ fields: { ...values, subjectId: subject.id } }),
            intro: (
              <>
                <Button
                  label={subject.isActive ? "Stop teaching it" : "Teach it again"}
                  variant="secondary"
                  onPress={() => {
                    forms.close();
                    confirmAction(area, {
                      title: subject.isActive ? `Stop teaching ${subject.name}?` : `Teach ${subject.name} again?`,
                      message: subject.isActive ? "It leaves new mark sheets and the timetable. Marks already entered are kept." : "It comes back for new mark sheets.",
                      confirm: subject.isActive ? "Stop" : "Teach again",
                      action: "studies.toggleSubject",
                      fields: { subjectId: subject.id, active: subject.isActive ? "false" : "true" },
                      onDone: reload,
                    });
                  }}
                />
                {tvet ? (
                  <Button
                    label="Delete module"
                    variant="danger"
                    onPress={() => {
                      forms.close();
                      void beginTypedDelete(area, {
                        action: "studies.deleteModule",
                        fields: { subjectId: subject.id },
                        nameOf: (confirm) => String(confirm.moduleName ?? subject.name),
                        title: `Delete ${subject.name}?`,
                        open: forms.open,
                        success: `${subject.name} deleted.`,
                        onDone: reload,
                      });
                    }}
                  />
                ) : null}
              </>
            ),
            onDone: reload,
          });
        }

        return (
          <>
            <Section
              title={data.level}
              sub={data.yearName ? `Teachers for ${data.yearName}` : undefined}
              action={data.canManage ? <Button label={`Add ${word}`} variant="secondary" onPress={() => openAdd()} /> : undefined}
            >
              {data.subjects.length === 0 ? <Empty title={`No ${tvet ? "modules" : (frame?.wording.subjects ?? "subjects")} yet`} /> : null}
              {data.subjects.map((subject) => (
                <Row
                  key={subject.id}
                  muted={!subject.isActive}
                  title={`${subject.name}${subject.code ? ` (${subject.code})` : ""}`}
                  lines={[
                    tvet
                      ? [subject.kind ? data.moduleKindLabels[subject.kind] : null, subject.trade?.name, subject.credits ? `${subject.credits} credits` : null].filter(Boolean).join(" · ")
                      : `Out of ${fmtNumber(subject.maxMarks)}${subject.periodsPerWeek ? ` · ${subject.periodsPerWeek} periods a week` : ""}`,
                    subject.teacherLines.length > 0 ? subject.teacherLines.join(" · ") : "No teacher yet",
                  ]}
                  right={subject.isActive ? undefined : <Badge>Not taught</Badge>}
                  onPress={data.canManage ? () => openEdit(subject) : undefined}
                />
              ))}
            </Section>
            {!data.canManage ? <Body muted>Only the Director of Studies and administrators change {tvet ? "modules" : (frame?.wording.subjects ?? "subjects")}.</Body> : null}
            <Downloads area={area} pdf={`studies/${data.slug}/export?format=pdf`} excel={`studies/${data.slug}/export`} />
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
