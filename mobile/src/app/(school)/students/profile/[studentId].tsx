import { router, useLocalSearchParams } from "expo-router";
import { Linking, View } from "react-native";

import { fmtDate, fmtDay } from "../../../../lib/format";
import { label, photoUrl, useFrame } from "../../../../school/frame";
import { changePhoto } from "../../../../school/photo";
import { studentFields, studentValues } from "../../../../school/student-forms";
import { Button, Notice } from "../../../../ui/components";
import { confirmAction, FormModal, useForms } from "../../../../ui/forms";
import { Avatar, Badge, Body, Details, Downloads, Heading, Inline, Panel, Row, Section, ViewScreen } from "../../../../ui/kit";
import { space } from "../../../../ui/theme";
import { statusTone } from "../../../../school/roster";

type Enrollment = {
  id: string;
  isActive: boolean;
  enrolledAt: string;
  endedAt: string | null;
  class: { id: string; name: string; academicYearId: string };
  academicYear: { name: string };
};

type Data = {
  student: {
    id: string;
    name: string;
    studentNumber: string;
    status: string;
    gender: string | null;
    dateOfBirth: string | null;
    admissionDate: string;
    phone: string | null;
    email: string | null;
    parent1Name: string | null;
    parent1Phone: string | null;
    parent2Name: string | null;
    parent2Phone: string | null;
    district: string | null;
    sector: string | null;
    cell: string | null;
    village: string | null;
    photoPublicId: string | null;
  };
  currentEnrollment: Enrollment | null;
  enrollments: Enrollment[];
  parent1Usable: boolean;
  canEdit: boolean;
  canCall: boolean;
  canDelete: boolean;
  canUndoExpulsion: boolean;
  reportCardTerms: { id: string; name: string; isCurrent: boolean }[];
  links: { discipline: boolean; studies: boolean; permissions: boolean };
};

/** The student profile, as the website shows it, with every action it offers. */
export default function StudentProfile() {
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;
  const features = new Set(frame?.features.map((feature) => feature.key));

  return (
    <ViewScreen<Data> area={area} view="students.profile" query={{ studentId }} title={(data) => data.student.name}>
      {(data, reload) => {
        const s = data.student;
        const address = [s.village, s.cell, s.sector, s.district].filter(Boolean).join(", ");
        const edit = () =>
          forms.open({
            title: `Edit ${s.name}`,
            action: "students.updateStudent",
            fields: studentFields(frame),
            initial: { ...studentValues(s), studentId: s.id },
            prepare: (values) => ({ fields: { ...values, studentId: s.id } }),
            success: "Saved.",
            onDone: reload,
          });

        return (
          <>
            <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
              <Avatar uri={photoUrl(frame, s.photoPublicId, 192)} name={s.name} size={72} />
              <View style={{ flex: 1, gap: 4 }}>
                <Heading sub={`Student ID ${s.studentNumber}`}>{s.name}</Heading>
                <Badge tone={statusTone(s.status)}>{label(frame, "studentStatus", s.status)}</Badge>
              </View>
            </View>
            {data.currentEnrollment ? (
              <Row
                title={`${data.currentEnrollment.class.name} · ${data.currentEnrollment.academicYear.name}`}
                href={`/students/class/${data.currentEnrollment.class.id}`}
              />
            ) : (
              <Body muted>Not currently in {w?.aClass ?? "a class"}.</Body>
            )}

            <Inline>
              {data.canEdit ? <Button label="Edit" onPress={edit} /> : null}
              {data.canEdit ? (
                <Button label="Change photo" variant="secondary" onPress={() => changePhoto(area, "students", s.id, reload)} />
              ) : null}
              {data.canEdit && s.photoPublicId ? (
                <Button
                  label="Remove photo"
                  variant="secondary"
                  onPress={() =>
                    confirmAction(area, {
                      title: "Remove the photo?",
                      message: `${s.name}'s photo is deleted.`,
                      confirm: "Remove",
                      danger: true,
                      action: "photos.remove",
                      fields: { kind: "students", ownerId: s.id },
                      onDone: reload,
                    })
                  }
                />
              ) : null}
              {data.canUndoExpulsion ? (
                <Button
                  label="Undo expulsion"
                  variant="secondary"
                  onPress={() =>
                    confirmAction(area, {
                      title: `Undo ${s.name}'s expulsion?`,
                      message: "Their status goes back to what it was before. The decision stays in their discipline history.",
                      confirm: "Undo expulsion",
                      action: "discipline.undoExpulsion",
                      args: { studentId: s.id },
                      onDone: reload,
                    })
                  }
                />
              ) : null}
            </Inline>

            <View style={{ gap: space.sm }}>
              {features.has("permissions") ? (
                <Button label="Grant a permission to leave" variant="secondary" onPress={() => router.push(`/permissions/new?studentId=${s.id}`)} />
              ) : null}
              {features.has("discipline") ? (
                <Button label="Record a violation" variant="secondary" onPress={() => router.push(`/discipline/new?studentId=${s.id}`)} />
              ) : null}
            </View>

            <Section title="Parent 1">
              <Details items={[["Name", s.parent1Name], ["Phone", s.parent1Phone]]} />
              {data.parent1Usable && data.canCall ? (
                <Button label={`Call ${s.parent1Name ?? "Parent 1"}`} onPress={() => Linking.openURL(`tel:${s.parent1Phone}`)} />
              ) : null}
              {!data.parent1Usable ? (
                <Notice tone="warning">
                  {s.parent1Phone ? "This number is not a Rwandan mobile number, so it cannot be texted or called." : "No phone number for Parent 1."}
                </Notice>
              ) : null}
            </Section>
            {s.parent2Name || s.parent2Phone ? (
              <Section title="Parent 2" sub="On record only: never texted.">
                <Details items={[["Name", s.parent2Name], ["Phone", s.parent2Phone]]} />
              </Section>
            ) : null}

            <Section title="Details">
              <Details
                items={[
                  ["Gender", s.gender ? label(frame, "gender", s.gender) : null],
                  ["Date of birth", s.dateOfBirth ? fmtDay(s.dateOfBirth) : null],
                  ["Admission date", fmtDay(s.admissionDate)],
                  ["Student phone", s.phone],
                  ["Student email", s.email],
                  ["Address", address],
                ]}
              />
            </Section>

            <Section title="Enrolment history">
              {data.enrollments.length === 0 ? (
                <Body muted>No enrolments recorded for the current academic year.</Body>
              ) : (
                data.enrollments.map((entry) => (
                  <Row
                    key={entry.id}
                    muted={!entry.isActive}
                    title={`${entry.class.name} · ${entry.academicYear.name}`}
                    lines={[`From ${fmtDate(entry.enrolledAt)}${entry.endedAt ? ` to ${fmtDate(entry.endedAt)}` : ""}`]}
                    right={<Badge tone={entry.isActive ? "success" : "neutral"}>{entry.isActive ? "Current" : "Ended"}</Badge>}
                  />
                ))
              )}
            </Section>

            <Section title="More about this student">
              {data.links.discipline ? <Row title="Discipline" lines={["Conduct marks and violations"]} href={`/discipline/student/${s.id}`} /> : null}
              {data.links.studies && data.currentEnrollment ? (
                <Row
                  title="Marks and results"
                  lines={[`${data.currentEnrollment.class.name} results`]}
                  href={`/studies/class/${data.currentEnrollment.class.id}/results`}
                />
              ) : null}
              {data.links.permissions ? <Row title="Permissions" lines={["Permissions to leave the school"]} href="/permissions" /> : null}
            </Section>

            {data.currentEnrollment && data.reportCardTerms.length > 0 ? (
              <Section title="Report card">
                {data.reportCardTerms.map((term) => (
                  <Panel key={term.id}>
                    <Body>
                      {term.name}
                      {term.isCurrent ? " (current)" : ""}
                    </Body>
                    <Downloads
                      area={area}
                      label="Report card"
                      pdf={`studies/classes/${data.currentEnrollment!.class.id}/report-cards?period=${term.id}&student=${s.id}`}
                    />
                  </Panel>
                ))}
              </Section>
            ) : null}

            <Section title="This student's record">
              <Downloads area={area} pdf={`students/${s.id}/export?format=pdf`} excel={`students/${s.id}/export`} />
            </Section>

            {data.canDelete ? (
              <Section title="Delete student" sub={`Removes ${s.name} from every list. You can restore them from Deleted.`}>
                <Button
                  label="Delete student"
                  variant="danger"
                  onPress={() =>
                    confirmAction(area, {
                      title: `Delete ${s.name}?`,
                      message: `They leave every list, ${w?.class ?? "class"}, count and search, and their current enrolment is ended. Their records are kept, and you can restore them from Deleted.`,
                      confirm: "Delete student",
                      danger: true,
                      action: "students.delete",
                      args: { studentId: s.id },
                      success: `${s.name} deleted.`,
                      onDone: () => router.back(),
                    })
                  }
                />
              </Section>
            ) : null}
            <FormModal area={area} config={forms.config} onClose={forms.close} />
          </>
        );
      }}
    </ViewScreen>
  );
}
