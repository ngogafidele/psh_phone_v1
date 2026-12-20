import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";

import { api } from "../../../api/client";
import type { PermissionList, PermissionRow, PermissionStatus } from "../../../api/types";
import { useApi } from "../../../api/useApi";
import { useSchool } from "../../../auth/session";
import { formatKigali } from "../../../lib/time";
import { Button, Choices, Muted, Notice } from "../../../ui/components";
import { colors, space } from "../../../ui/theme";

const FILTERS: { value: PermissionStatus; label: string }[] = [
  { value: "out", label: "Out" },
  { value: "overdue", label: "Overdue" },
  { value: "upcoming", label: "Not left yet" },
  { value: "returned", label: "Returned" },
];

/** The gate list: who is out or late, with Mark returned on each row. */
export default function Permissions() {
  const school = useSchool();
  const params = useLocalSearchParams<{ status?: PermissionStatus }>();
  const [status, setStatus] = useState<PermissionStatus>(params.status ?? "out");
  const { data, error, loading, fetchedAt, reload } = useApi<PermissionList>(`/schools/${school.id}/permissions?status=${status}`);
  const [returning, setReturning] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const markReturned = (row: PermissionRow) => {
    Alert.alert(`Confirm ${row.student.name} is back?`, "The time now and your name are recorded.", [
      { text: "Not yet", style: "cancel" },
      {
        text: "They are back",
        onPress: async () => {
          setReturning(row.id);
          setMessage(null);

          try {
            await api(`/schools/${school.id}/permissions/${row.id}/return`, { method: "POST" });
            setMessage({ tone: "success", text: `${row.student.name} is marked as returned.` });
            await reload();
          } catch (caught) {
            setMessage({ tone: "error", text: (caught as Error).message });
          } finally {
            setReturning(null);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.screen}>
      <View style={{ padding: space.lg, gap: space.md }}>
        <Choices options={FILTERS} value={status} onChange={setStatus} />
        {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
      </View>

      <FlatList
        data={data?.permissions ?? []}
        keyExtractor={(item) => item.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.sm }}
        ListEmptyComponent={data && !loading ? <Muted>Nobody here right now.</Muted> : undefined}
        ListFooterComponent={
          fetchedAt ? (
            <Muted>
              Updated {formatKigali(fetchedAt)}.{data && data.pageCount > 1 ? " Showing the newest 25." : ""}
            </Muted>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name} onPress={() => router.push(`/students/${item.student.id}`)}>
              {item.student.name}
            </Text>
            <Text style={styles.meta}>
              {item.destination} · {item.reason}
            </Text>
            <Text style={[styles.meta, item.status === "overdue" && { color: colors.danger }]}>
              Left {formatKigali(item.departsAt)} · due back {formatKigali(item.returnsBy)}
              {item.returnedAt ? ` · back ${formatKigali(item.returnedAt)}` : ""}
            </Text>
            <Text style={styles.meta}>Granted by {item.grantedBy}</Text>
            {item.status === "out" || item.status === "overdue" ? (
              <Button label="Mark returned" variant="secondary" busy={returning === item.id} onPress={() => markReturned(item)} />
            ) : null}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  row: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: space.md,
    gap: 4,
  },
  name: { fontSize: 16, fontWeight: "600", color: colors.primary },
  meta: { fontSize: 13, color: colors.muted },
});
