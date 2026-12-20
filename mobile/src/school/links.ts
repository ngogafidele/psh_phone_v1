import { Alert, Share } from "react-native";

import { fmtDateTime } from "../lib/format";

type Delivery =
  | { via: "email" | "sms"; status: "sent"; to: string }
  | { via: "email" | "sms"; status: "failed"; to: string; reason: string }
  | { via: "none"; reason: string };

/**
 * After a login or password link is issued: says how it went out, and offers
 * to pass the link on by any app on the phone, as the website's Copy does.
 */
export function showIssuedLink(title: string, link: { url: string; expiresAt: string } | null, delivery: Delivery | null) {
  const sent = !delivery
    ? ""
    : delivery.via === "none"
      ? `Not sent: ${delivery.reason}`
      : delivery.status === "sent"
        ? `Sent by ${delivery.via === "sms" ? "SMS" : "email"} to ${delivery.to}.`
        : `Sending by ${delivery.via === "sms" ? "SMS" : "email"} to ${delivery.to} failed: ${delivery.reason}`;
  const expiry = link ? `The link works until ${fmtDateTime(link.expiresAt)}.` : "";

  Alert.alert(title, [sent, expiry, link ? "You can also pass the link on yourself." : ""].filter(Boolean).join("\n\n"), [
    ...(link ? [{ text: "Share the link", onPress: () => void Share.share({ message: link.url }) }] : []),
    { text: "Done", style: "cancel" as const },
  ]);
}
