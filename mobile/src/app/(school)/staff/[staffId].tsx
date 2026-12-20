import { router, useLocalSearchParams } from "expo-router";
import { Linking, View } from "react-native";

import { fmtDate, fmtDay, fmtNumber, plural } from "../../../lib/format";
import { label, photoUrl, useFrame } from "../../../school/frame";
import { showIssuedLink } from "../../../school/links";
import { optionsFrom } from "../../../school/options";
import { changePhoto } from "../../../school/photo";
import { staffFields, staffValues, type StaffRow } from "../../../school/staff-forms";
import { Button, Toggle } from "../../../ui/components";
import { confirmAction, FormModal, kigaliToday, quickAction, useForms } from "../../../ui/forms";
import { Avatar, Badge, Body, Details, Downloads, Heading, Inline, Row, Section, Stat, StatGrid, ViewScreen } from "../../../ui/kit";
import { space } from "../../../ui/theme";

type Data = {
  member: StaffRow & {
    id: string;
    staffNumber: string;
    photoPublicId: string | null;
    studiesManager: boolean;
    disciplineManager: boolean;
    studiesManagerSetAt: string | null;
    studiesManagerSetBy: { name: string } | null;
    disciplineManagerSetAt: string | null;
    disciplineManagerSetBy: { name: string } | null;
    user: { id: string; name: string; email: string | null; username: string | null; phone: string | null; isActive: boolean; mustChangePassword: boolean } | null;
  };
  membershipHere: { role: string } | null;
  service: number;
  assignments: {
    id: string;
    role: string;
    isActive: boolean;
    assignedAt: string;
    endedAt: string | null;
    class: { id: string; name: string; level: string };
    subject: { id: string; name: string; code: string | null; level: string } | null;
    academicYear: { name: string };
  }[];
  classes: { id: string; name: string; level: string; trade: { name: string } | null }[];
  subjects: { id: string; name: string; code: string | null; level: string; trade: { name: string } | null }[];
  attendance: {
    term: { name: string } | null;
    records: { id: string; date: string; status: string; minutesLate: number | null; notes: string | null; recordedBy: { name: string } }[];
    summary: { recorded: number; present: number; late: number; absent: number; excused: number; onLeave: number; attendanceRate: number | null };
  };
  leave: {
    id: string;
    type: string;
    status: string;
    startDate: string;
    endDate: string;
    reason: string | null;
    decisionNote: string | null;
    requestedBy: { name: string };
    decidedBy: { name: string } | null;
  }[];
  load: { posts: number; subjects: number; lessons: number } | null;
  canManageAssignments: boolean;
  canResetPassword: boolean;
  canChangeRole: boolean;
  canEditDetails: boolean;
  canEditPhoto: boolean;
  canDelete: boolean;
  showStudies: boolean;
  canSetStudiesManager: boolean;
  showDiscipline: boolean;
  canSetDisciplineManager: boolean;
  isMatronOrPatron: boolean;
};

/** A staff profile: details, account, posts, attendance and leave, with what the website lets this person do. */
export default function StaffProfile() {
  const { staffId } = useLocalSearchParams<{ staffId: string }>();
  const { frame, area } = useFrame();
  const forms = useForms();
  const w = frame?.wording;

  return (
    <ViewScreen<Data> area={area} view="staff.profile" query={{ staffId }} title={(data) => data.member.name}>
      {(data, reload) => {
        const m = data.member;
        const position = m.position === "OTHER" && m.positionOther ? m.positionOther : label(frame, "position", m.position);

        return (
          <>
            <View style={{ flexDirection: "row", gap: space.md, alignItems: "center" }}>
              <Avatar uri={photoUrl(frame, m.photoPublicId, 192)} name={m.name} size={72} />
              <View style={{ flex: 1, gap: 4 }}>
                <Heading sub={`Staff ID ${m.staffNumber} · ${position}`}>{m.name}</Heading>
                <Badge tone={m.status === "ACTIVE" ? "success" : m.status === "ON_LEAVE" ? "warning" : "neutral"}>{label(frame, "staffStatus", m.status)}</Badge>
              </View>
            </View>

            <Inline>
              {data.canEditDetails ? (
                <Button
                  label="Edit details"
                  onPress={() =>
                    forms.open({
                      title: `Edit ${m.name}`,
                      action: "staff.update",
                      args: { staffMemberId: m.id },
                      fields: staffFields(frame, true),
                      initial: staffValues(m),
                      intro: data.load ? (
                        <Body muted>
                          Now: {plural(data.load.posts, "post", "posts")}, {plural(data.load.subjects, w?.subject ?? "subject", w?.subjects ?? "subjects")},{" "}
                          {plural(data.load.lessons, "lesson", "lessons")} a week. Leaving, a suspension or a non-teaching position ends them.
                        </Body>
                      ) : undefined,
                      onDone: reload,
                    })
                  }
                />
              ) : null}
              {data.canEditPhoto ? <Button label="Change photo" variant="secondary" onPress={() => changePhoto(area, "staff", m.id, reload)} /> : null}
              {data.canEditPhoto && m.photoPublicId ? (
                <Button
                  label="Remove photo"
                  variant="secondary"
                  onPress={() =>
                    confirmAction(area, {
                      title: "Remove the photo?",
                      message: `${m.name}'s photo is deleted.`,
                      confirm: "Remove",
                      danger: true,
                      action: "photos.remove",
                      fields: { kind: "staff", ownerId: m.id },
                      onDone: reload,
                    })
                  }
                />
              ) : null}
            </Inline>

            <Details
              items={[
                ["Gender", label(frame, "gender", m.gender)],
                ["Date of birth", m.dateOfBirth ? fmtDay(m.dateOfBirth) : null],
                ["Phone", m.phone],
                ["Email", m.email],
                ["Employment", label(frame, "employmentType", m.employmentType)],
                ["Department", m.department],
                ["Qualification", m.qualification],
                ["Hired", `${fmtDay(m.hireDate)} · ${plural(data.service, "year", "years")} of service`],
                ...(m.endDate ? ([["Left", fmtDay(m.endDate)]] as [string, string][]) : []),
              ]}
            />
            {m.phone ? <Button label={`Call ${m.name}`} variant="secondary" onPress={() => Linking.openURL(`tel:${m.phone}`)} /> : null}

            <Section title="Login">
              {m.user ? (
                <Details
                  items={[
                    ["Signs in with", m.user.username ?? m.user.email],
                    ["Role here", data.membershipHere ? label(frame, "role", data.membershipHere.role) : "No access to this school"],
                    ["State", !m.user.isActive ? "Deactivated" : m.user.mustChangePassword ? "Waiting for them to choose a password" : "Active"],
                  ]}
                />
              ) : (
                <Body muted>No login. Edit their details and add an email or phone, then ask an administrator to give them one.</Body>
              )}
              <Inline>
                {data.canResetPassword ? (
                  <Button
                    label="Reset password"
                    variant="secondary"
                    onPress={() =>
                      confirmAction(area, {
                        title: `Reset ${m.name}'s password?`,
                        message: "Their password stops working at once. A link goes to them to choose a new one.",
                        confirm: "Reset password",
                        danger: true,
                        action: "staff.resetPassword",
                        args: { staffMemberId: m.id },
                        onDone: (result) => showIssuedLink("Password reset", result.link as never, result.delivery as never),
                      })
                    }
                  />
                ) : null}
                {data.canChangeRole && data.membershipHere ? (
                  <Button
                    label={data.membershipHere.role === "SCHOOL_ADMIN" ? "Make staff" : "Make administrator"}
                    variant="secondary"
                    onPress={() =>
                      confirmAction(area, {
                        title: data.membershipHere!.role === "SCHOOL_ADMIN" ? `Make ${m.name} staff?` : `Make ${m.name} a school administrator?`,
                        message:
                          data.membershipHere!.role === "SCHOOL_ADMIN"
                            ? "They lose administration of this school only."
                            : "They can administer this school: staff, classes, settings and messaging.",
                        confirm: "Change role",
                        action: "staff.changeRole",
                        args: { staffMemberId: m.id, role: data.membershipHere!.role === "SCHOOL_ADMIN" ? "STAFF" : "SCHOOL_ADMIN" },
                        success: "Role changed.",
                        onDone: reload,
                      })
                    }
                  />
                ) : null}
              </Inline>
            </Section>

            {(data.showStudies && data.canSetStudiesManager) || (data.showDiscipline && data.canSetDisciplineManager) ? (
              <Section title="Extra responsibilities">
                {data.showStudies && data.canSetStudiesManager ? (
                  <Toggle
                    label="Studies manager"
                    hint={`Manages ${w?.subjects ?? "subjects"}, marks, report cards and timetables, like the Director of Studies.${m.studiesManagerSetBy ? ` Last changed by ${m.studiesManagerSetBy.name}.` : ""}`}
                    value={m.studiesManager}
                    onChange={(on) => quickAction(area, "staff.setStudiesManager", { args: { staffMemberId: m.id, on } }, on ? "Now a Studies manager." : "No longer a Studies manager.").then(reload)}
                  />
                ) : null}
                {data.showDiscipline && data.canSetDisciplineManager ? (
                  <Toggle
                    label="Discipline manager"
                    hint={`Manages the violations, the red line and decisions.${data.isMatronOrPatron ? " As a matron or patron they already manage the violations list." : ""}${m.disciplineManagerSetBy ? ` Last changed by ${m.disciplineManagerSetBy.name}.` : ""}`}
                    value={m.disciplineManager}
                    onChange={(on) => quickAction(area, "staff.setDisciplineManager", { args: { staffMemberId: m.id, on } }, on ? "Now a Discipline manager." : "No longer a Discipline manager.").then(reload)}
                  />
                ) : null}
              </Section>
            ) : null}

            <Section
              title="Posts this year"
              action={
                data.canManageAssignments ? (
                  <Button
                    label="Add a post"
                    variant="secondary"
                    onPress={() =>
                      forms.open({
                        title: `Add a post for ${m.name}`,
                        action: "staff.createAssignment",
                        initial: { staffMemberId: m.id, role: "SUBJECT_TEACHER" },
                        prepare: (values) => ({ fields: { ...values, staffMemberId: m.id } }),
                        fields: [
                          { name: "role", label: "Role", kind: "select", options: optionsFrom(frame, "assignmentRole") },
                          {
                            name: "classId",
                            label: w?.Class ?? "Class",
                            kind: "select",
                            options: data.classes.map((entry) => ({ value: entry.id, label: entry.trade ? `${entry.name} · ${entry.trade.name}` : entry.name })),
                          },
                          {
                            name: "subjectId",
                            label: w?.Subject ?? "Subject",
                            kind: "select",
                            allowEmpty: `No ${w?.subject ?? "subject"} (a ${w?.classTeacher ?? "class teacher"} post)`,
                            options: data.subjects.map((subject) => ({
                              value: subject.id,
                              label: `${subject.name}${subject.code ? ` (${subject.code})` : ""}`,
                              hint: [subject.level, subject.trade?.name].filter(Boolean).join(" · "),
                            })),
                          },
                        ],
                        success: "Post added.",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              {data.assignments.length === 0 ? (
                <Body muted>No posts this year.</Body>
              ) : (
                data.assignments.map((post) => (
                  <Row
                    key={post.id}
                    muted={!post.isActive}
                    title={`${label(frame, "assignmentRole", post.role)} · ${post.class.name}`}
                    lines={[
                      post.subject ? `${post.subject.name}${post.subject.code ? ` (${post.subject.code})` : ""}` : null,
                      `From ${fmtDate(post.assignedAt)}${post.endedAt ? ` to ${fmtDate(post.endedAt)}` : ""}`,
                    ]}
                    right={
                      post.isActive && data.canManageAssignments ? (
                        <Button
                          label="End"
                          variant="secondary"
                          onPress={() =>
                            confirmAction(area, {
                              title: "End this post?",
                              message: "It stays in the history as ended.",
                              confirm: "End post",
                              action: "staff.endAssignment",
                              fields: { assignmentId: post.id },
                              onDone: reload,
                            })
                          }
                        />
                      ) : (
                        <Badge tone={post.isActive ? "success" : "neutral"}>{post.isActive ? "Active" : "Ended"}</Badge>
                      )
                    }
                  />
                ))
              )}
            </Section>

            <Section
              title={`Attendance${data.attendance.term ? ` · ${data.attendance.term.name}` : ""}`}
              action={
                data.canManageAssignments && data.attendance.term ? (
                  <Button
                    label="Record"
                    variant="secondary"
                    onPress={() =>
                      forms.open({
                        title: `Record ${m.name}'s attendance`,
                        action: "staff.recordAttendance",
                        initial: { date: kigaliToday(), status: "PRESENT" },
                        prepare: (values) => ({ fields: { ...values, staffMemberId: m.id } }),
                        fields: [
                          { name: "date", label: "Date", kind: "date" },
                          { name: "status", label: "Status", kind: "select", options: optionsFrom(frame, "attendanceStatus") },
                          { name: "minutesLate", label: "Minutes late", kind: "number", hint: "Only for Late." },
                          { name: "notes", label: "Notes", kind: "multiline" },
                        ],
                        success: "Attendance recorded.",
                        onDone: reload,
                      })
                    }
                  />
                ) : undefined
              }
            >
              <StatGrid>
                <Stat label="Attendance rate" value={data.attendance.summary.attendanceRate === null ? "—" : `${data.attendance.summary.attendanceRate}%`} />
                <Stat label="Days recorded" value={fmtNumber(data.attendance.summary.recorded)} />
                <Stat label="Late" value={fmtNumber(data.attendance.summary.late)} />
                <Stat label="Absent" value={fmtNumber(data.attendance.summary.absent)} tone={data.attendance.summary.absent > 0 ? "warning" : undefined} />
              </StatGrid>
              {data.attendance.records.map((record) => (
                <Row
                  key={record.id}
                  title={`${fmtDay(record.date)} · ${label(frame, "attendanceStatus", record.status)}${record.minutesLate ? `, ${record.minutesLate} minutes` : ""}`}
                  lines={[record.notes, `Recorded by ${record.recordedBy.name}`]}
                />
              ))}
            </Section>

            <Section
              title="Leave"
              action={
                <Button
                  label="Request leave"
                  variant="secondary"
                  onPress={() =>
                    forms.open({
                      title: `Leave for ${m.name}`,
                      action: "staff.createLeave",
                      initial: { type: "ANNUAL", startDate: kigaliToday(), endDate: kigaliToday() },
                      prepare: (values) => ({ fields: { ...values, staffMemberId: m.id } }),
                      fields: [
                        { name: "type", label: "Type", kind: "select", options: optionsFrom(frame, "leaveType") },
                        { name: "startDate", label: "First day", kind: "date" },
                        { name: "endDate", label: "Last day", kind: "date" },
                        { name: "reason", label: "Reason", kind: "multiline" },
                      ],
                      success: "Leave requested.",
                      onDone: reload,
                    })
                  }
                />
              }
            >
              {data.leave.length === 0 ? (
                <Body muted>No leave recorded.</Body>
              ) : (
                data.leave.map((entry) => (
                  <Row
                    key={entry.id}
                    title={`${label(frame, "leaveType", entry.type)} · ${fmtDay(entry.startDate)} to ${fmtDay(entry.endDate)}`}
                    lines={[
                      entry.reason,
                      `Asked by ${entry.requestedBy.name}`,
                      entry.decidedBy ? `${label(frame, "leaveStatus", entry.status)} by ${entry.decidedBy.name}${entry.decisionNote ? `: ${entry.decisionNote}` : ""}` : null,
                    ]}
                    right={
                      entry.status === "PENDING" && data.canManageAssignments ? (
                        <Button
                          label="Decide"
                          variant="secondary"
                          onPress={() =>
                            forms.open({
                              title: "Approve or reject this leave",
                              action: "staff.decideLeave",
                              initial: { decision: "APPROVED" },
                              prepare: (values) => ({ fields: { ...values, leaveRequestId: entry.id } }),
                              fields: [
                                {
                                  name: "decision",
                                  label: "Decision",
                                  kind: "select",
                                  options: [
                                    { value: "APPROVED", label: "Approve" },
                                    { value: "REJECTED", label: "Reject" },
                                  ],
                                },
                                { name: "decisionNote", label: "Note", kind: "multiline" },
                              ],
                              success: "Decision saved.",
                              onDone: reload,
                            })
                          }
                        />
                      ) : (
                        <Badge tone={entry.status === "APPROVED" ? "success" : entry.status === "REJECTED" ? "danger" : "warning"}>{label(frame, "leaveStatus", entry.status)}</Badge>
                      )
                    }
                  />
                ))
              )}
            </Section>

            <Section title="This staff member's record">
              <Downloads area={area} pdf={`staff/${m.id}/export?format=pdf`} excel={`staff/${m.id}/export`} />
              {frame?.features.some((feature) => feature.key === "timetable") ? <Row title="Their timetable" href={`/timetable/teacher/${m.id}`} /> : null}
            </Section>

            {data.canDelete ? (
              <Section title="Delete staff member" sub={`Removes ${m.name} from every list and ends their access here. You can restore them from Deleted.`}>
                <Button
                  label="Delete staff member"
                  variant="danger"
                  onPress={() =>
                    confirmAction(area, {
                      title: `Delete ${m.name}?`,
                      message: "Their posts end and their login loses this school. Their records are kept, and you can restore them from Deleted.",
                      confirm: "Delete staff member",
                      danger: true,
                      action: "staff.delete",
                      args: { staffMemberId: m.id },
                      success: `${m.name} deleted.`,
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
