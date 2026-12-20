import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { api, ApiError } from "../../../api/client";
import type { ParentNotice, Violation } from "../../../api/types";
import { useApi } from "../../../api/useApi";
import { useSchool } from "../../../auth/session";
import { toKigaliDate } from "../../../lib/time";
import { Button, Field, Loading, Muted, Notice, Screen, Title, Toggle } from "../../../ui/components";
import { colors, space } from "../../../ui/theme";

/**
 * Record a violation for one student. The points start at the violation's
 * usual deduction and can be lowered, never raised; the server checks again.
 * The date is today unless changed. Texting Parent 1 is off until chosen.
 */
export default function RecordViolation() {
  const school = useSchool();
  const { studentId, studentName } = useLocalSearchParams<{ studentId: string; studentName?: string }>();
  const { data, error: loadError, loading } = useApi<{ violations: Violation[] }>(`/schools/${school.id}/violations`);
  const [violation, setViolation] = useState<Violation | null>(null);
  const [points, setPoints] = useState("");
  const [occurredAt, setOccurredAt] = useState(toKigaliDate(new Date()));
  const [notes, setNotes] = useState("");
  const [notifyParent, setNotifyParent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<{ pointsNow: number; notice: ParentNotice } | null>(null);
  const canText = school.features.includes("messaging");

  if (!studentId) {
    return (
      <Screen>
        <Muted>Choose a student first.</Muted>
        <Button label="Find a student" onPress={() => router.replace("/students?then=violation")} />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen>
        <Title>Violation recorded</Title>
        <Notice tone="success">
          {studentName ?? "The student"} now has {done.pointsNow} of 40 points this term.
        </Notice>
        {done.notice?.ok === true ? <Notice tone="success">Parent 1 is being texted at {done.notice.to}.</Notice> : null}
        {done.notice?.ok === false ? <Notice tone="warning">Parent 1 was not texted: {done.notice.error}</Notice> : null}
        <Button label="Back to today" onPress={() => router.dismissTo("/today")} />
      </Screen>
    );
  }

  const choose = (candidate: Violation) => {
    setViolation(candidate);
    setPoints(String(candidate.defaultDeduction));
  };

  const submit = async () => {
    if (!violation) {
      setError(new ApiError("Choose the violation.", 422));
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await api<{ pointsNow: number; parentNotice: ParentNotice }>(`/schools/${school.id}/discipline/records`, {
        method: "POST",
        body: {
          studentId,
          violationId: violation.id,
          occurredAt: occurredAt.trim(),
          pointsDeducted: points.trim() === "" ? "" : Number(points),
          notes: notes.trim() || undefined,
          notifyParent: canText && notifyParent,
        },
      });
      setDone({ pointsNow: result.pointsNow, notice: result.parentNotice });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught : new ApiError((caught as Error).message, 0));
    } finally {
      setBusy(false);
    }
  };

  const fieldError = (key: string) => error?.fieldErrors?.[key]?.[0];

  return (
    <Screen>
      <Title>{studentName ?? "Student"}</Title>
      {loadError ? <Notice tone="error">{loadError}</Notice> : null}
      {error ? <Notice tone="error">{error.message}</Notice> : null}

      <Text style={styles.label}>Violation</Text>
      {loading && !data ? <Loading /> : null}
      <View style={{ gap: space.sm }}>
        {data?.violations.map((candidate) => {
          const selected = candidate.id === violation?.id;

          return (
            <Pressable
              key={candidate.id}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => choose(candidate)}
              style={[styles.option, selected && styles.optionSelected]}
            >
              <Text style={[styles.optionName, selected && { color: colors.primary }]}>{candidate.name}</Text>
              <Text style={styles.optionMeta}>Up to {candidate.defaultDeduction} points</Text>
            </Pressable>
          );
        })}
      </View>
      {data && data.violations.length === 0 ? <Muted>This school has no violations set up yet.</Muted> : null}

      {violation ? (
        <Field
          label="Points to deduct"
          value={points}
          onChangeText={setPoints}
          keyboardType="number-pad"
          hint={`0 to ${violation.defaultDeduction}.`}
          error={fieldError("pointsDeducted")}
        />
      ) : null}
      <Field label="Date" value={occurredAt} onChangeText={setOccurredAt} placeholder="2026-12-20" autoCapitalize="none" error={fieldError("occurredAt")} />
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline maxLength={500} />

      {canText ? (
        <Toggle
          label="Text Parent 1"
          hint="Uses one SMS from the school's wallet. The standard Kinyarwanda message is sent."
          value={notifyParent}
          onChange={setNotifyParent}
        />
      ) : null}

      <Button label="Record violation" onPress={submit} busy={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: "500", color: colors.text },
  option: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: space.md,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionName: { fontSize: 15, fontWeight: "600", color: colors.text },
  optionMeta: { fontSize: 13, color: colors.muted },
});
