import { Stack, router, type Href } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { PermissionList } from "../../api/types";
import { useApi } from "../../api/useApi";
import { useSession } from "../../auth/session";
import { fmtDay, fmtNumber } from "../../lib/format";
import { formatKigali } from "../../lib/time";
import { useFrame } from "../../school/frame";
import { Button, Notice } from "../../ui/components";
import { Downloads, Inline, Row, Section, Stat, StatGrid, ViewScreen } from "../../ui/kit";
import { colors, space } from "../../ui/theme";

type Dashboard = {
  stats: {
    students: number;
    classes: number;
    staff: number;
    violations: number;
    disciplineRecordsThisTerm: number;
    smsSentThisTerm: number;
    smsWallet: number;
    subjects: number;
  };
  academicYear: { name: string } | null;
  term: { name: string; startDate: string; endDate: string } | null;
  offered: string[];
  settings: boolean;
  attention: string[];
};

/** Where each feature opens on the phone. */
const FEATURE_HREF: Record<string, Href> = {
  students: "/students/overview",
  staff: "/staff",
  discipline: "/discipline",
  messaging: "/messaging",
  permissions: "/permissions",
  studies: "/studies",
  timetable: "/timetable",
};

/**
 * The school's first screen, as the website's dashboard: who and when, the
 * key figures, what needs attention, the gate at a glance, and every feature
 * this person is offered.
 */
export default function Home() {
  const { frame, area, error: frameError } = useFrame();
  const { state } = useSession();
  const permissionsOn = frame?.features.some((feature) => feature.key === "permissions") ?? false;
  const gate = useApi<PermissionList>(permissionsOn ? `/schools/${area.kind === "school" ? area.schoolId : ""}/permissions?status=overdue` : null);
  const me = state.status === "signedIn" ? state.me : null;
  const w = frame?.wording;

  return (
    <ViewScreen<Dashboard> area={area} view="dashboard">
      {(data) => (
        <>
          <Stack.Screen options={{ title: frame?.school.name ?? "School" }} />
          {frameError ? <Notice tone="error">{frameError}</Notice> : null}

          <View style={{ gap: 2 }}>
            <Text style={styles.hello}>Hello{me ? `, ${me.user.name.split(" ")[0]}` : ""}</Text>
            <Text style={styles.muted}>
              {data.academicYear
                ? `${data.academicYear.name}${data.term ? ` · ${data.term.name}, ${fmtDay(data.term.startDate)} to ${fmtDay(data.term.endDate)}` : ""}`
                : "No academic year has been set up for this school yet."}
            </Text>
          </View>

          <StatGrid>
            {data.offered.includes("students") ? (
              <Stat
                label="Students"
                value={fmtNumber(data.stats.students)}
                hint={`${fmtNumber(data.stats.classes)} ${data.stats.classes === 1 ? (w?.class ?? "class") : (w?.classes ?? "classes")}`}
                onPress={() => router.push("/students/overview")}
              />
            ) : null}
            {data.offered.includes("staff") ? (
              <Stat label="Staff" value={fmtNumber(data.stats.staff)} onPress={() => router.push("/staff")} />
            ) : null}
            {data.offered.includes("discipline") && data.term ? (
              <Stat
                label="Violations recorded"
                value={fmtNumber(data.stats.disciplineRecordsThisTerm)}
                hint={`In ${data.term.name}`}
                onPress={() => router.push("/discipline")}
              />
            ) : null}
            {data.offered.includes("messaging") ? (
              <Stat
                label="SMS left"
                value={fmtNumber(data.stats.smsWallet)}
                tone={data.stats.smsWallet <= 0 ? "danger" : undefined}
                hint={data.term ? `${fmtNumber(data.stats.smsSentThisTerm)} sent in ${data.term.name}` : "In the school's wallet"}
                onPress={() => router.push("/messaging")}
              />
            ) : data.offered.includes("studies") ? (
              <Stat label={w?.Subjects ?? "Subjects"} value={fmtNumber(data.stats.subjects)} hint="Offered" onPress={() => router.push("/studies")} />
            ) : null}
          </StatGrid>

          {data.attention.length > 0 ? (
            <Section title="Needs attention">
              {data.attention.includes("no_sms") ? (
                <Pressable onPress={() => router.push("/messaging")}>
                  <Notice tone="warning">The school has no SMS left, so no texts can go to parents. Go to Messaging.</Notice>
                </Pressable>
              ) : null}
              {data.attention.includes("no_year") ? (
                <Pressable onPress={() => router.push("/settings")}>
                  <Notice tone="warning">
                    No academic year is set up yet, so {w?.classes ?? "classes"} and terms cannot be used. Go to settings.
                  </Notice>
                </Pressable>
              ) : null}
            </Section>
          ) : null}

          {permissionsOn && gate.data ? (
            <Section title="At the gate">
              <StatGrid>
                <Stat label="Out now" value={gate.data.summary.out} onPress={() => router.push("/permissions?status=out")} />
                <Stat
                  label="Overdue"
                  value={gate.data.summary.overdue}
                  tone={gate.data.summary.overdue > 0 ? "danger" : undefined}
                  onPress={() => router.push("/permissions?status=overdue")}
                />
              </StatGrid>
              {gate.data.permissions.slice(0, 5).map((row) => (
                <Row
                  key={row.id}
                  title={row.student.name}
                  lines={[`Due back ${formatKigali(row.returnsBy)}`]}
                  href={`/students/${row.student.id}`}
                />
              ))}
            </Section>
          ) : null}

          <View style={{ gap: space.sm }}>
            {permissionsOn ? <Button label="Grant a permission to leave" onPress={() => router.push("/students?then=permission")} /> : null}
            {data.offered.includes("discipline") ? (
              <Button label="Record a violation" variant="secondary" onPress={() => router.push("/students?then=violation")} />
            ) : null}
            <Button label="Find a student" variant="secondary" onPress={() => router.push("/students")} />
          </View>

          <Section title="School features">
            {(frame?.features ?? []).map((feature) =>
              FEATURE_HREF[feature.key] ? (
                <Row key={feature.key} title={feature.name} lines={[feature.description]} href={FEATURE_HREF[feature.key]} />
              ) : null,
            )}
            {data.settings ? <Row title="Settings" lines={["The school's profile, academic calendar and invoices."]} href="/settings" /> : null}
            {frame?.isMonitor ? <Row title="Deleted" lines={["Deleted students, staff and discipline records, with Restore."]} href="/deleted" /> : null}
            {frame && !frame.isMonitor ? <Row title="Help" lines={["Write to Prime Systems Hub's support team."]} href="/support" /> : null}
          </Section>

          <Section title="School summary">
            <Downloads area={area} pdf="export?format=pdf" excel="export" />
          </Section>

          <Inline>
            {me?.user.isSystemMonitor ? <Button label="All schools" variant="secondary" onPress={() => router.push("/system")} /> : null}
            <Button label="Account" variant="secondary" onPress={() => router.push("/account")} />
          </Inline>
        </>
      )}
    </ViewScreen>
  );
}

const styles = StyleSheet.create({
  hello: { fontSize: 22, fontWeight: "700", color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
});
