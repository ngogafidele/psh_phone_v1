import { router } from "expo-router";

import { fmtNumber, plural } from "../../../lib/format";
import { useFrame } from "../../../school/frame";
import { classFields } from "../../../school/student-forms";
import { Button } from "../../../ui/components";
import { FormModal, useForms } from "../../../ui/forms";
import { Downloads, Empty, Inline, Row, Section, Stat, StatGrid, ViewScreen } from "../../../ui/kit";

type Data = {
  overview: { total: number; boys: number; girls: number; classes: number };
  classes: { id: string; name: string; level: string; capacity: number; studentCount: number; boys: number; girls: number }[];
  academicYear: { id: string; name: string } | null;
  academicYears: { id: string; name: string }[];
  trades?: { id: string; name: string }[];
  levels: string[];
  canCreateClass: boolean;
  canOpenSettings: boolean;
};

/** Students: the counts and the year's physical classes, as the website's Students page. */
export default function StudentsOverview() {
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="students.overview" title="Students">
      {(data, reload) => {
        const createClass = () =>
          forms.open({
            title: `Create ${w?.class ?? "class"}`,
            action: "students.createClass",
            fields: classFields(frame, data),
            initial: { academicYearId: data.academicYear?.id ?? data.academicYears[0]?.id ?? "", capacity: "40" },
            submitLabel: `Create ${w?.class ?? "class"}`,
            success: `${w?.Class ?? "Class"} created.`,
            onDone: reload,
          });

        return (
          <>
            <Inline>
              {data.canCreateClass ? <Button label={`Create ${w?.class ?? "class"}`} onPress={createClass} /> : null}
              <Button label="Students list" variant="secondary" onPress={() => router.push("/students/list")} />
            </Inline>
            <StatGrid>
              <Stat label="Total students" value={fmtNumber(data.overview.total)} tone="info" />
              <Stat label="Boys" value={fmtNumber(data.overview.boys)} />
              <Stat label="Girls" value={fmtNumber(data.overview.girls)} />
              <Stat
                label={w?.Classes ?? "Classes"}
                value={fmtNumber(data.overview.classes)}
                hint={data.academicYear ? `Academic year ${data.academicYear.name}` : undefined}
              />
            </StatGrid>

            <Section title={`Physical ${w?.classes ?? "classes"}`}>
              {data.academicYears.length === 0 ? (
                <Empty title="No academic year set up">
                  An academic year is needed before {w?.classes ?? "classes"} can be created for this school.
                </Empty>
              ) : data.classes.length === 0 ? (
                <Empty title={`No physical ${w?.classes ?? "classes"} yet`}>Create {w?.aClass ?? "a class"} to start enrolling students.</Empty>
              ) : (
                data.classes.map((entry) => (
                  <Row
                    key={entry.id}
                    title={entry.name}
                    lines={[
                      `${entry.level} · ${fmtNumber(entry.studentCount)} of ${fmtNumber(entry.capacity)} places`,
                      `${plural(entry.boys, "boy", "boys")} · ${plural(entry.girls, "girl", "girls")}`,
                    ]}
                    href={`/students/class/${entry.id}`}
                  />
                ))
              )}
            </Section>

            <Section title="All students">
              <Downloads area={area} pdf="students/export?format=pdf" excel="students/export" />
            </Section>
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
