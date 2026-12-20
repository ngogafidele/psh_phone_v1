import { Link, router } from "expo-router";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { PermissionList } from "../../api/types";
import { useApi } from "../../api/useApi";
import { useSchool, useSession } from "../../auth/session";
import { formatKigali } from "../../lib/time";
import { Button, Card, Muted, Notice } from "../../ui/components";
import { colors, space } from "../../ui/theme";

/** The gate at a glance: who is out, who is late, and the two main jobs. */
export default function Today() {
  const school = useSchool();
  const { state } = useSession();
  const permissionsOn = school.features.includes("permissions");
  const disciplineOn = school.features.includes("discipline");
  const { data, error, loading, fetchedAt, reload } = useApi<PermissionList>(
    permissionsOn ? `/schools/${school.id}/permissions?status=overdue` : null,
  );

  const name = state.status === "signedIn" ? state.me.user.name.split(" ")[0] : "";

  return (
    <SafeAreaView style={{ flex: 1 }} edges={["bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
      >
        <Text style={styles.hello}>Hello{name ? `, ${name}` : ""}</Text>

        {error ? <Notice tone="error">{error}</Notice> : null}

        {permissionsOn && data ? (
          <View style={styles.stats}>
            <Stat label="Out now" value={data.summary.out} onPress={() => router.push("/permissions?status=out")} />
            <Stat
              label="Overdue"
              value={data.summary.overdue}
              tone={data.summary.overdue > 0 ? "danger" : undefined}
              onPress={() => router.push("/permissions?status=overdue")}
            />
            <Stat label="Not left yet" value={data.summary.upcoming} onPress={() => router.push("/permissions?status=upcoming")} />
          </View>
        ) : null}

        <View style={{ gap: space.sm }}>
          {permissionsOn ? (
            <Button label="Grant a permission to leave" onPress={() => router.push("/students?then=permission")} />
          ) : null}
          {disciplineOn ? (
            <Button label="Record a violation" variant="secondary" onPress={() => router.push("/students?then=violation")} />
          ) : null}
          <Button label="Find a student" variant="secondary" onPress={() => router.push("/students")} />
        </View>

        {permissionsOn && data && data.permissions.length > 0 ? (
          <Card>
            <Text style={styles.cardTitle}>Overdue</Text>
            {data.permissions.slice(0, 5).map((row) => (
              <Link key={row.id} href={`/students/${row.student.id}`} asChild>
                <Pressable accessibilityRole="link" style={styles.row}>
                  <Text style={styles.rowName}>{row.student.name}</Text>
                  <Text style={styles.late}>Due back {formatKigali(row.returnsBy)}</Text>
                </Pressable>
              </Link>
            ))}
          </Card>
        ) : null}

        {fetchedAt ? <Muted>Updated {formatKigali(fetchedAt)}. Pull down to refresh.</Muted> : null}

        <Button label="Account" variant="secondary" onPress={() => router.push("/account")} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value, tone, onPress }: { label: string; value: number; tone?: "danger"; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress} style={styles.stat}>
      <Text style={[styles.statValue, tone === "danger" && { color: colors.danger }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg },
  hello: { fontSize: 22, fontWeight: "700", color: colors.text },
  stats: { flexDirection: "row", gap: space.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    alignItems: "center",
  },
  statValue: { fontSize: 26, fontWeight: "700", color: colors.text },
  statLabel: { fontSize: 13, color: colors.muted, textAlign: "center" },
  cardTitle: { fontSize: 16, fontWeight: "600", color: colors.text },
  row: { paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: colors.border },
  rowName: { fontSize: 15, color: colors.text, fontWeight: "500" },
  late: { fontSize: 13, color: colors.danger },
});
