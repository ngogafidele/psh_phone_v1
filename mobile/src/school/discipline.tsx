import { Alert } from "react-native";

import { runAction, type ActionResult, type Area, type Fields } from "../api/school";
import { fmtDateTime } from "../lib/format";
import type { FormConfig } from "../ui/forms";
import { Badge, type Tone } from "../ui/kit";

export function PointsBadge({ current, startingPoints = 40, redLine }: { current: number; startingPoints?: number; redLine?: number | null }) {
  const tone: Tone = redLine !== null && redLine !== undefined && current < redLine ? "danger" : current < startingPoints * 0.75 ? "warning" : "success";

  return <Badge tone={tone}>{`${current} / ${startingPoints}`}</Badge>;
}

export function StandingBadge({ standing }: { standing: string }) {
  if (standing === "clear") return null;

  return standing === "needs-decision" ? <Badge tone="danger">Needs a decision</Badge> : <Badge tone="warning">Decision taken</Badge>;
}

export const SMS_LABEL: Record<string, string> = {
  PENDING: "Sending",
  SENT: "Sent",
  DELIVERED: "Delivered",
  FAILED: "Failed",
};

export function smsTone(status: string): Tone {
  return status === "DELIVERED" ? "success" : status === "FAILED" ? "danger" : status === "SENT" ? "info" : "neutral";
}

/**
 * Lets the person read, and change, the text to Parent 1 before it goes:
 * the website's own wording is loaded first, and only a changed text is sent
 * as the person's own (`smsBody`); the server adds the school's number.
 */
export async function withTextEditor(
  area: Area,
  open: (config: FormConfig) => void,
  options: {
    preview: { action: string; fields?: Fields; args?: Record<string, unknown> };
    title: string;
    action: string;
    fields?: Fields;
    args?: Record<string, unknown>;
    submitLabel: string;
    success: string;
    onDone: (result: ActionResult) => void;
  },
) {
  try {
    const preview = await runAction(area, options.preview.action, { fields: options.preview.fields, args: options.preview.args });

    if (!preview.ok) {
      Alert.alert("Cannot open the text", preview.error ?? "The text could not be loaded.");
      return;
    }

    const standard = String(preview.standardWords ?? "");
    const line = preview.standardLine ? String(preview.standardLine) : null;
    const phone = preview.contactPhone ? String(preview.contactPhone) : null;

    open({
      title: options.title,
      action: options.action,
      submitLabel: options.submitLabel,
      success: options.success,
      initial: { smsBody: String(preview.words ?? "") },
      fields: [
        {
          name: "smsBody",
          label: "Text to Parent 1",
          kind: "multiline",
          hint: phone ? `Your number, ${phone}, is added at the end.` : line ? `Ends with: ${line}` : undefined,
        },
      ],
      prepare: (values) => {
        const body = typeof values.smsBody === "string" ? values.smsBody : "";

        return { fields: { ...options.fields, ...(body.trim() !== standard.trim() ? { smsBody: body } : {}) }, args: options.args };
      },
      onDone: options.onDone,
    });
  } catch (error) {
    Alert.alert("Cannot open the text", (error as Error).message);
  }
}

/** The texts sent about a record, a permission or a decision, newest first. */
export async function showTexts(area: Area, subject: Record<string, string>) {
  try {
    const result = await runAction(area, "notices.list", { args: subject });

    if (!result.ok) {
      Alert.alert("Texts", result.error ?? "The texts could not be loaded.");
      return;
    }

    const messages = (result.messages as { body: string; toPhone: string; status: string; createdAt: string; failureReason: string | null; requestedBy: string }[]) ?? [];

    Alert.alert(
      "Texts to Parent 1",
      messages.length === 0
        ? "No text has been sent."
        : messages
            .map(
              (message) =>
                `${fmtDateTime(message.createdAt)} · ${SMS_LABEL[message.status] ?? message.status} · to ${message.toPhone} · by ${message.requestedBy}${message.failureReason ? `\n${message.failureReason}` : ""}\n“${message.body}”`,
            )
            .join("\n\n"),
    );
  } catch (error) {
    Alert.alert("Texts", (error as Error).message);
  }
}
