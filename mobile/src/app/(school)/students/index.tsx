import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { api } from "../../../api/client";
import type { StudentSearchResult } from "../../../api/types";
import { useSchool } from "../../../auth/session";
import { Field, Loading, Muted, Notice } from "../../../ui/components";
import { colors, space } from "../../../ui/theme";

const STATUS_LABEL: Record<string, string> = {
  INACTIVE: "Inactive",
  GRADUATED: "Graduated",
  TRANSFERRED: "Transferred",
  EXPELLED: "Expelled",
};

/**
 * Find a student by name or student number. Opened with `then=permission` or
 * `then=violation`, choosing a student goes straight to that form.
 */
export default function FindStudent() {
  const school = useSchool();
  const { then } = useLocalSearchParams<{ then?: "permission" | "violation" }>();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StudentSearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    const term = query.trim();

    if (term.length < 2) {
      setResults(null);
      return;
    }

    // Wait for a pause in typing, so a slow connection is not flooded.
    const timer = setTimeout(async () => {
      const call = ++latest.current;
      setBusy(true);

      try {
        const answer = await api<{ students: StudentSearchResult[] }>(
          `/schools/${school.id}/students?q=${encodeURIComponent(term)}`,
        );

        if (call === latest.current) {
          setResults(answer.students);
          setError(null);
        }
      } catch (caught) {
        if (call === latest.current) setError((caught as Error).message);
      } finally {
        if (call === latest.current) setBusy(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query, school.id]);

  const open = (student: StudentSearchResult) => {
    if (then === "permission") {
      router.push({ pathname: "/permissions/new", params: { studentId: student.id, studentName: student.name } });
    } else if (then === "violation") {
      router.push({ pathname: "/discipline/new", params: { studentId: student.id, studentName: student.name } });
    } else {
      router.push(`/students/${student.id}`);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={{ padding: space.lg, gap: space.sm }}>
        <Field
          label="Name or student number"
          value={query}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
          returnKeyType="search"
          hint={then === "permission" ? "Choose who is leaving." : then === "violation" ? "Choose the student." : undefined}
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
      </View>

      {busy && !results ? <Loading /> : null}

      <FlatList
        data={results ?? []}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}
        ListEmptyComponent={results && !busy ? <Muted>No student matches “{query.trim()}”.</Muted> : undefined}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" onPress={() => open(item)} style={styles.row}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.meta}>
              {item.studentNumber}
              {item.className ? ` · ${item.className}` : ""}
              {STATUS_LABEL[item.status] ? ` · ${STATUS_LABEL[item.status]}` : ""}
            </Text>
          </Pressable>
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
    marginBottom: space.sm,
  },
  name: { fontSize: 16, fontWeight: "600", color: colors.text },
  meta: { fontSize: 13, color: colors.muted, marginTop: 2 },
});
