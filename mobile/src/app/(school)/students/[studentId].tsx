import { router, useLocalSearchParams } from "expo-router";
import { Image, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import type { StudentCard } from "../../../api/types";
import { useApi } from "../../../api/useApi";
import { useSchool } from "../../../auth/session";
import { formatKigali } from "../../../lib/time";
import { Button, Card, Loading, Muted, Notice } from "../../../ui/components";
import { colors, space } from "../../../ui/theme";

const PERMISSION_LABEL = { upcoming: "Not left yet", out: "Out", overdue: "Overdue", returned: "Returned" };

/**
 * One student, for the gate or the corridor: who they are, this term's points,
 * whether they are out, and Parent 1 with a Call button. As on the website,
 * everyone sees Parent 1's number but only senior members get Call.
 */
export default function StudentCardScreen() {
  const school = useSchool();
  const { studentId } = useLocalSearchParams<{ studentId: string }>();
  const { data, error, loading, reload } = useApi<{ student: StudentCard }>(`/schools/${school.id}/students/${studentId}`);
  const student = data?.student;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={loading && !!student} onRefresh={reload} />}
    >
      {error ? <Notice tone="error">{error}</Notice> : null}
      {!student && loading ? <Loading /> : null}

      {student ? (
        <>
          <View style={styles.header}>
            {student.photoUrl ? (
              <Image source={{ uri: student.photoUrl }} style={styles.photo} accessibilityLabel={`Photo of ${student.name}`} />
            ) : (
              <View style={[styles.photo, styles.initials]}>
                <Text style={styles.initialsText}>{initials(student.name)}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{student.name}</Text>
              <Muted>
                {student.studentNumber}
                {student.className ? ` · ${student.className}` : ""}
              </Muted>
              {student.status !== "ACTIVE" ? <Text style={styles.status}>{student.status.toLowerCase()}</Text> : null}
            </View>
          </View>

          {student.openPermission ? (
            <Notice tone={student.openPermission.status === "overdue" ? "error" : "info"}>
              {PERMISSION_LABEL[student.openPermission.status]}: {student.openPermission.destination}, due back{" "}
              {formatKigali(student.openPermission.returnsBy)}.
            </Notice>
          ) : null}

          <Card>
            <Text style={styles.cardTitle}>Parent 1</Text>
            <Text style={styles.value}>{student.parent1.name ?? "No name on file"}</Text>
            <Text style={styles.value}>{student.parent1.phone ?? "No number on file"}</Text>
            {student.parent1.phone && student.parent1.canCall ? (
              <Button label={`Call ${student.parent1.name ?? "Parent 1"}`} onPress={() => Linking.openURL(`tel:${student.parent1.phone}`)} />
            ) : null}
          </Card>

          {student.points ? (
            <Card>
              <Text style={styles.cardTitle}>Discipline, {student.points.term}</Text>
              <Text style={styles.points}>{student.points.current} of 40 points</Text>
              {student.points.deducted > 0 ? <Muted>{student.points.deducted} deducted this term.</Muted> : null}
            </Card>
          ) : null}

          <View style={{ gap: space.sm }}>
            {school.features.includes("permissions") && student.status === "ACTIVE" && !student.openPermission ? (
              <Button
                label="Grant permission to leave"
                onPress={() =>
                  router.push({ pathname: "/permissions/new", params: { studentId: student.id, studentName: student.name } })
                }
              />
            ) : null}
            {student.openPermission && student.openPermission.status !== "upcoming" ? (
              <Button label="Go to the gate list to confirm the return" variant="secondary" onPress={() => router.push("/permissions?status=out")} />
            ) : null}
            {school.features.includes("discipline") && student.status !== "EXPELLED" ? (
              <Button
                label="Record a violation"
                variant="secondary"
                onPress={() =>
                  router.push({ pathname: "/discipline/new", params: { studentId: student.id, studentName: student.name } })
                }
              />
            ) : null}
            <Button
              label="Full profile, details and history"
              variant="secondary"
              onPress={() => router.push(`/students/profile/${student.id}`)}
            />
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  header: { flexDirection: "row", gap: space.md, alignItems: "center" },
  photo: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primarySoft },
  initials: { alignItems: "center", justifyContent: "center" },
  initialsText: { fontSize: 22, fontWeight: "700", color: colors.primary },
  name: { fontSize: 20, fontWeight: "700", color: colors.text },
  status: { fontSize: 13, color: colors.warning, marginTop: 2, textTransform: "capitalize" },
  cardTitle: { fontSize: 15, fontWeight: "600", color: colors.text },
  value: { fontSize: 15, color: colors.text },
  points: { fontSize: 22, fontWeight: "700", color: colors.text },
});
