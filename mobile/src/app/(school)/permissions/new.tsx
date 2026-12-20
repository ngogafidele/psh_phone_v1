import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";

import { api, ApiError } from "../../../api/client";
import type { ParentNotice } from "../../../api/types";
import { useSchool } from "../../../auth/session";
import { formatKigali, parseKigaliDateTime, toKigaliDateTime, tomorrowAt } from "../../../lib/time";
import { Button, Choices, Field, Muted, Notice, Screen, Title, Toggle } from "../../../ui/components";

type BackBy = "1h" | "2h" | "4h" | "tomorrow" | "other";

const BACK_BY: { value: BackBy; label: string }[] = [
  { value: "1h", label: "In 1 hour" },
  { value: "2h", label: "In 2 hours" },
  { value: "4h", label: "In 4 hours" },
  { value: "tomorrow", label: "Tomorrow 8:00" },
  { value: "other", label: "Another time" },
];

/**
 * Grant a permission to leave. The student leaves now; the return time is a
 * quick choice or typed. Texting Parent 1 is off until chosen, as on the
 * website, and the text is the school's standard one.
 */
export default function GrantPermission() {
  const school = useSchool();
  const { studentId, studentName } = useLocalSearchParams<{ studentId: string; studentName?: string }>();
  const [destination, setDestination] = useState("");
  const [reason, setReason] = useState("");
  const [backBy, setBackBy] = useState<BackBy>("2h");
  const [otherTime, setOtherTime] = useState("");
  const [notifyParent, setNotifyParent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [done, setDone] = useState<{ notice: ParentNotice } | null>(null);
  const canText = school.features.includes("messaging");

  const returnsBy = useMemo(() => {
    const now = Date.now();

    switch (backBy) {
      case "1h":
        return new Date(now + 60 * 60 * 1000);
      case "2h":
        return new Date(now + 2 * 60 * 60 * 1000);
      case "4h":
        return new Date(now + 4 * 60 * 60 * 1000);
      case "tomorrow":
        return tomorrowAt(8);
      default:
        return parseKigaliDateTime(otherTime);
    }
  }, [backBy, otherTime]);

  if (!studentId) {
    return (
      <Screen>
        <Muted>Choose a student first.</Muted>
        <Button label="Find a student" onPress={() => router.replace("/students?then=permission")} />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen>
        <Title>{studentName ?? "The student"} may leave</Title>
        <Notice tone="success">The permission is saved. The gate list shows them as out.</Notice>
        {done.notice?.ok === true ? <Notice tone="success">Parent 1 is being texted at {done.notice.to}.</Notice> : null}
        {done.notice?.ok === false ? <Notice tone="warning">Parent 1 was not texted: {done.notice.error}</Notice> : null}
        <Button label="Back to today" onPress={() => router.dismissTo("/today")} />
        <Button label="Open the gate list" variant="secondary" onPress={() => router.replace("/permissions?status=out")} />
      </Screen>
    );
  }

  const submit = async () => {
    if (!returnsBy) {
      setError(new ApiError("Enter when the student is due back, like 2026-12-20 16:30.", 422, undefined, { returnsBy: ["Enter a date and time."] }));
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const result = await api<{ parentNotice: ParentNotice }>(`/schools/${school.id}/permissions`, {
        method: "POST",
        body: {
          studentId,
          destination,
          reason,
          departsAt: toKigaliDateTime(new Date()),
          returnsBy: toKigaliDateTime(returnsBy),
          notifyParent: canText && notifyParent,
        },
      });
      setDone({ notice: result.parentNotice });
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
      {error ? <Notice tone="error">{error.message}</Notice> : null}

      <Field label="Where are they going?" value={destination} onChangeText={setDestination} maxLength={120} error={fieldError("destination")} />
      <Field label="Why?" value={reason} onChangeText={setReason} maxLength={300} multiline error={fieldError("reason")} />

      <Muted>Leaves now. Due back:</Muted>
      <Choices options={BACK_BY} value={backBy} onChange={setBackBy} />
      {backBy === "other" ? (
        <Field
          label="Due back (Kigali time)"
          value={otherTime}
          onChangeText={setOtherTime}
          placeholder="2026-12-20 16:30"
          autoCapitalize="none"
          error={fieldError("returnsBy")}
        />
      ) : null}
      {returnsBy ? <Muted>Due back {formatKigali(returnsBy)}.</Muted> : null}

      {canText ? (
        <Toggle
          label="Text Parent 1"
          hint="Uses one SMS from the school's wallet. The standard Kinyarwanda message is sent."
          value={notifyParent}
          onChange={setNotifyParent}
        />
      ) : null}

      <Button label="Grant permission" onPress={submit} busy={busy} />
    </Screen>
  );
}
