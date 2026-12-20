/**
 * Checks the SwiftQom configuration against their live API.
 *
 * The default run only reads the account's sender IDs, which costs nothing
 * and proves the key. Sending is opt-in, because it texts a real phone and is
 * billed. See the "Live API" section of context/swiftqom-api.md.
 *
 *   node scripts/check-swiftqom.mts                          # key + sender IDs
 *   node scripts/check-swiftqom.mts --send 0788123456        # one test SMS
 *   node scripts/check-swiftqom.mts --status <id> 0788123456 # delivery of one
 *
 * Reads SWIFTQOM_API_KEY, SWIFTQOM_SENDER_ID and SWIFTQOM_API_URL from .env.
 * The key itself is never printed.
 */

import { normaliseRwandanPhone } from "../lib/messaging/provider.ts";
import {
  createSwiftQomProvider,
  fetchSwiftQomSenders,
  swiftQomConfigFromEnv,
} from "../lib/messaging/swiftqom.ts";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env: fall back to the shell's environment.
}

const args = process.argv.slice(2);
const after = (name: string, offset = 1) => {
  const index = args.indexOf(name);
  return index >= 0 ? (args[index + offset] ?? null) : null;
};

// process.exitCode rather than process.exit(): exiting with fetch sockets
// still open trips a libuv assertion on Windows.
async function main(): Promise<number> {
  const config = swiftQomConfigFromEnv();

  if (!config) {
    console.log("SWIFTQOM_API_KEY is not set — the app will use the log driver and send nothing.");
    return 1;
  }

  console.log(`API base:   ${config.baseUrl}`);
  console.log(`Sender ID:  ${config.senderId ?? "(unset — sending will be refused)"}`);

  const senders = await fetchSwiftQomSenders(config);

  if (!senders.ok) {
    console.log(`\nFAIL  ${senders.error}`);
    return 1;
  }

  console.log("\nOK    key accepted");
  console.log("Sender IDs on the account:");

  for (const sender of senders.senders) {
    console.log(`  - ${sender.senderId} (${sender.status ?? "status not reported"})`);
  }

  if (senders.senders.length === 0) {
    console.log("  (none — register one with SwiftQom before sending)");
  }

  if (config.senderId) {
    const mine = senders.senders.find(
      (sender) => sender.senderId.toLowerCase() === config.senderId!.toLowerCase(),
    );

    if (!mine) {
      console.log(`\nWARN  ${config.senderId} is not registered on this account.`);
    } else if (mine.status && mine.status.toLowerCase() !== "approved") {
      console.log(`\nWARN  ${config.senderId} is ${mine.status} — messages may be refused.`);
    }
  }

  const sendTo = after("--send");

  if (sendTo) {
    const to = normaliseRwandanPhone(sendTo);

    if (!to) {
      console.log(`\nFAIL  "${sendTo}" is not a Rwandan mobile number.`);
      return 1;
    }

    const result = await createSwiftQomProvider().send({
      to,
      body: "Test message from Prime School Hub. No action needed.",
    });

    console.log(
      result.ok
        ? `\nOK    sent to ${to}: message id ${result.providerMessageId ?? "(none returned)"}, status ${result.providerStatus ?? "(none)"}`
        : `\nFAIL  send to ${to}: ${result.error}`,
    );

    if (!result.ok) return 1;
  }

  const statusOf = after("--status");
  const statusPhone = after("--status", 2);

  if (statusOf) {
    const to = statusPhone ? normaliseRwandanPhone(statusPhone) : null;

    if (!to) {
      console.log("\nFAIL  --status needs the message id and the number it went to.");
      return 1;
    }

    const result = await createSwiftQomProvider().checkDelivery!({ providerMessageId: statusOf, to });

    console.log(
      result.ok
        ? `\nOK    ${statusOf}: ${result.state} (provider: ${result.providerStatus ?? "none"})${result.detail ? ` — ${result.detail}` : ""}`
        : `\nFAIL  status of ${statusOf}: ${result.error}`,
    );

    if (!result.ok) return 1;
  }

  return 0;
}

process.exitCode = await main();
