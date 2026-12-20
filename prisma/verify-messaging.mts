/**
 * Messaging checks — the SMS wording and the SwiftQom contract.
 *
 * Needs no database and no network: `fetch` is stubbed, so what is checked is
 * exactly the request this app would send, against the live contract probed
 * on 2026-09-24 ("Live API" in context/swiftqom-api.md), and how it reads each
 * reply. Against the real service: `node scripts/check-swiftqom.mts`.
 *
 *   node prisma/verify-messaging.mts
 */

import { normaliseRwandanPhone, toDeliveryState } from "../lib/messaging/provider.ts";
import {
  createSwiftQomProvider,
  fetchSwiftQomSenders,
  parseSendResponse,
  parseStatusResponse,
  swiftQomConfigFromEnv,
} from "../lib/messaging/swiftqom.ts";
import {
  BROADCAST_MAX_SEGMENTS,
  SMS_MAX_LENGTH,
  composeBroadcast,
  composeGuardianNotice,
  gsm7Length,
  smsSegments,
  toGsm7,
} from "../lib/messaging/templates.ts";
import { planRecipients } from "../lib/messaging/recipients.ts";
import { broadcastSchema } from "../lib/schemas/messaging.ts";

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(
    `  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
  if (condition) pass += 1;
  else fail += 1;
}

console.log("Templates");

const short = composeGuardianNotice({
  schoolName: "Kigali Heights Academy",
  contactPhone: "+250788123456",
  studentName: "Aline Uwase",
  violationName: "Late arrival",
  pointsDeducted: 2,
  currentPoints: 38,
  occurredOn: "24 Sep 2026",
});
ok("a short notice starts with the school", short.startsWith("Kigali Heights Academy:"), short);
ok("a short notice ends with the contact phone", short.endsWith("\nTel: +250788123456"), short);

const long = composeGuardianNotice({
  schoolName: "Groupe Scolaire Saint-Joseph de Nyamirambo",
  contactPhone: "+250788123456",
  studentName: "Jean-Baptiste Nshimiyimana Habimana",
  violationName: "Leaving the school compound without permission from the discipline master",
  pointsDeducted: 10,
  currentPoints: 22,
  occurredOn: "24 Sep 2026",
});
ok("a long notice fits one segment", (gsm7Length(long) ?? Infinity) <= SMS_MAX_LENGTH, `${gsm7Length(long)} units`);
ok("a trimmed notice uses ASCII dots, not …", long.includes("...") && !long.includes("…"), long);
ok("a trimmed notice keeps the contact phone", long.endsWith("\nTel: +250788123456"), long);

const accented = composeGuardianNotice({
  schoolName: "École Belle-Vue",
  contactPhone: "+250788123456",
  studentName: "Hélène Mukêshimana",
  violationName: "Tenue incorrecte – uniforme",
  pointsDeducted: 1,
  currentPoints: 39,
  occurredOn: "24 Sep 2026",
});
ok("accented and typographic text stays GSM-7", gsm7Length(accented) !== null, accented);
ok("GSM-7 accents are kept (é)", accented.includes("Hélène"));
ok("non-GSM accents are folded (ê → e)", accented.includes("Mukeshimana"));
ok("an en dash becomes a hyphen", accented.includes("incorrecte - uniforme"));
ok("an unfoldable character becomes ?", toGsm7("A✓B") === "A?B");
ok("extended characters count double", gsm7Length("[]") === 4);

console.log("Broadcast wording");

ok("empty text is 0 SMS", smsSegments("") === 0);
ok("160 units is one SMS", smsSegments("a".repeat(160)) === 1);
ok("161 units is two (153 a part)", smsSegments("a".repeat(161)) === 2);
ok("459 units is three", smsSegments("a".repeat(459)) === 3);
ok("460 units is four", smsSegments("a".repeat(460)) === 4);
ok("extended characters count toward the split", smsSegments("€".repeat(81)) === 2);
ok("a broadcast is trimmed and folded", composeBroadcast("  It’s — fine…  ") === "It's - fine...");
ok("Windows line endings become one unit", composeBroadcast("a\r\nb") === "a\nb");

const tooLong = broadcastSchema.safeParse({ body: "x".repeat(153 * BROADCAST_MAX_SEGMENTS + 1), studentIds: ["s1"] });
ok(`more than ${BROADCAST_MAX_SEGMENTS} SMS is refused`, !tooLong.success);
const blank = broadcastSchema.safeParse({ body: "   ", studentIds: ["s1"] });
ok("a blank message is refused", !blank.success);
const nobody = broadcastSchema.safeParse({ body: "Hello", studentIds: [] });
ok("a message to nobody is refused", !nobody.success);
const folded = broadcastSchema.safeParse({ body: " Hello “parents” ", studentIds: ["s1"] });
ok("the schema hands on the folded text", folded.success && folded.data.body === 'Hello "parents"');

console.log("Recipients");

const plan = planRecipients([
  { id: "a", parent1Phone: "0788 123 456" },
  { id: "b", parent1Phone: "+250788123456" }, // a sibling, written differently
  { id: "c", parent1Phone: null },
  { id: "d", parent1Phone: "  " },
  { id: "e", parent1Phone: "0252 123 456" }, // a landline
  { id: "f", parent1Phone: "0722000111" },
  { id: "a", parent1Phone: "0788 123 456" }, // ticked twice
]);
ok("siblings sharing a number get one message", plan.recipients.length === 2, plan.recipients.map((r) => r.to).join(", "));
ok("the first listed sibling owns the shared number", plan.recipients[0]!.student.id === "a" && plan.recipients[0]!.alsoCovers.map((s) => s.id).join() === "b");
ok("missing and blank numbers are skipped", plan.noNumber.map((s) => s.id).join() === "c,d");
ok("undiallable numbers are skipped separately", plan.invalidNumber.map((s) => s.id).join() === "e");
ok("a student listed twice counts once", plan.recipients.flatMap((r) => [r.student, ...r.alsoCovers]).filter((s) => s.id === "a").length === 1);

console.log("Phone numbers");

ok("0788… normalises", normaliseRwandanPhone("0788 123 456") === "+250788123456");
ok("250788… normalises", normaliseRwandanPhone("250788123456") === "+250788123456");
ok("a landline is refused", normaliseRwandanPhone("0252123456") === null);

console.log("Status words");

ok("capitalised prose values map", toDeliveryState("Delivered") === "delivered");
ok("JSON lowercase values map", toDeliveryState("queued") === "queued");
ok("an unfamiliar word is unknown, not guessed", toDeliveryState("processing") === "unknown");

console.log("Send reply");

const documented = parseSendResponse(
  {
    status: "success",
    data: [
      { recipient: "+250788000001", message_id: "other", status: "queued" },
      { recipient: "+250788123456", message_id: "msgid12345", status: "queued" },
    ],
    total_recipients: 2,
  },
  "+250788123456",
);
ok(
  "our entry is found by recipient, not position",
  documented.ok && documented.providerMessageId === "msgid12345" && documented.providerStatus === "queued",
);

const refused = parseSendResponse(
  { status: "success", data: [{ recipient: "+250788123456", status: "failed", error_message: "Invalid number" }] },
  "+250788123456",
);
ok("a per-recipient failure is a failure", !refused.ok && refused.error.includes("Invalid number"));

const missing = parseSendResponse(
  { status: "success", data: [{ recipient: "+250788000001", message_id: "x", status: "queued" }] },
  "+250788123456",
);
ok("a reply that omits our number is a failure", !missing.ok);

console.log("Status reply");

const schemaShape = parseStatusResponse({
  status: 200,
  data: { message_id: "msgid12345", phone: "+250788123456", status: "Failed", error_message: "Absent subscriber" },
});
ok(
  "the documented schema shape is read",
  schemaShape.ok && schemaShape.state === "failed" && schemaShape.detail === "Absent subscriber",
);

const proseShape = parseStatusResponse({
  status: "success",
  data: { message_id: "msgid12345", recipient: "+250788123456", status: "Delivered", delivered_at: "2026-09-24T10:00:00Z" },
});
ok(
  "the documented prose shape is read",
  proseShape.ok && proseShape.state === "delivered" && proseShape.deliveredAt?.toISOString() === "2026-09-24T10:00:00.000Z",
);

console.log("HTTP contract (fetch stubbed)");

type Captured = { url: string; init: RequestInit };
const captured: Captured[] = [];
const replies: Response[] = [];
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  captured.push({ url: String(input), init: init ?? {} });
  return replies.shift() ?? new Response("{}", { status: 200 });
}) as typeof fetch;

process.env.SWIFTQOM_API_KEY = "test-key";
process.env.SWIFTQOM_SENDER_ID = "SCHOOL";
delete process.env.SWIFTQOM_API_URL;

try {
  // The success reply of a real send is not yet observed; this is the shape
  // the status endpoint uses, which is the likeliest.
  replies.push(
    Response.json({ status: 200, data: { message_id: "0d4c-uuid", status: "queued" } }),
  );
  const sent = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  const request = captured.at(-1)!;
  const headers = new Headers(request.init.headers);
  const body = JSON.parse(String(request.init.body));

  ok("sends to the live endpoint", request.url === "https://swiftqom.io/api/dev/api/v1/send_sms", request.url);
  ok("as a POST", request.init.method === "POST");
  ok("with x-api-key auth, not Bearer", headers.get("x-api-key") === "test-key" && !headers.has("authorization"));
  ok(
    "with the live body: 12-digit phone, sender_id, message",
    body.phone === "250788123456" && body.sender_id === "SCHOOL" && body.message === "Hello",
    JSON.stringify(body),
  );
  ok("and records the message id", sent.ok && sent.providerMessageId === "0d4c-uuid");

  // The live API's own error shape, captured from a real validation failure.
  replies.push(
    Response.json(
      { message: "Please provide all required data", status: 400, trace_id: "" },
      { status: 400 },
    ),
  );
  const rejected = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok("an error reply surfaces its message", !rejected.ok && rejected.error.includes("Please provide all required data"));
  ok("a validation error does not stop a batch", !rejected.ok && !rejected.stopsBatch);

  // The live reply when the account has no credit, seen on 2026-09-24.
  replies.push(
    Response.json(
      { message: "Not enough credit to send message to RW", status: 400, trace_id: "" },
      { status: 400 },
    ),
  );
  const broke = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok("no credit stops a batch", !broke.ok && broke.stopsBatch === true, !broke.ok ? broke.error : "");

  replies.push(new Response("slow down", { status: 429 }));
  const limited = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok("the rate limit stops a batch", !limited.ok && limited.stopsBatch === true);

  replies.push(Response.json({ message: "Invalid API Key, not found", status: 400, trace_id: "" }, { status: 200 }));
  const disguised = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok("a 2xx whose body says 400 is still an error", !disguised.ok && disguised.error.includes("API key"));
  ok("a rejected key stops a batch", !disguised.ok && disguised.stopsBatch === true);

  // Cloudflare's bot challenge in front of swiftqom.io, seen from a hosted server.
  replies.push(
    new Response(
      '<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title></head></html>',
      { status: 403, headers: { "Content-Type": "text/html" } },
    ),
  );
  const challenged = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok(
    "a Cloudflare challenge is named, not dumped as HTML",
    !challenged.ok && challenged.error.includes("Cloudflare") && !challenged.error.includes("<"),
    !challenged.ok ? challenged.error : "",
  );
  ok("and stops a batch", !challenged.ok && challenged.stopsBatch === true);

  process.env.SWIFTQOM_SENDER_ID = "";
  const before = captured.length;
  const noSender = await createSwiftQomProvider().send({ to: "+250788123456", body: "Hello" });
  ok("no sender ID refuses without calling out", !noSender.ok && captured.length === before);
  ok("and stops a batch", !noSender.ok && noSender.stopsBatch === true);
  process.env.SWIFTQOM_SENDER_ID = "SCHOOL";

  replies.push(Response.json({ status: 200, data: { message_id: "0d4c-uuid", phone: "250788123456", status: "Delivered" } }));
  const status = await createSwiftQomProvider().checkDelivery!({ providerMessageId: "0d4c-uuid", to: "+250788123456" });
  const statusRequest = captured.at(-1)!;
  const statusBody = JSON.parse(String(statusRequest.init.body));
  ok("status uses the live endpoint", statusRequest.url === "https://swiftqom.io/api/dev/api/v1/sms_status", statusRequest.url);
  ok("with phone and message_id", statusRequest.init.method === "POST" && statusBody.phone === "250788123456" && statusBody.message_id === "0d4c-uuid");
  ok("and reads delivery", status.ok && status.state === "delivered");

  replies.push(Response.json({ message: "Message not found", status: 404, trace_id: "" }, { status: 404 }));
  const unknown = await createSwiftQomProvider().checkDelivery!({ providerMessageId: "nope", to: "+250788123456" });
  ok("an unknown message says so", !unknown.ok && unknown.error.includes("no record"));

  replies.push(new Response(null, { status: 204 }));
  const senders = await fetchSwiftQomSenders(swiftQomConfigFromEnv()!);
  ok("an account with no sender IDs (204) reads as none", senders.ok && senders.senders.length === 0);
} finally {
  globalThis.fetch = realFetch;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
