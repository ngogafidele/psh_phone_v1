import type { PrismaClient } from "../generated/prisma/client.ts";
import { SmsProviderKind } from "../generated/prisma/enums.ts";
import { createPindoProvider } from "./pindo.ts";
import type { SmsProvider } from "./provider.ts";
import { createSwiftQomProvider } from "./swiftqom.ts";

/**
 * Which driver actually sends.
 *
 * Two real providers (2026-11-03): SwiftQom, and Pindo as its backup. A
 * System Monitor chooses on /system which one new messages go through
 * (`SmsProviderSetting`); each message records its own (`SmsMessage.provider`),
 * so delivery is always asked of the provider that has it.
 *
 * Only a configured provider can be chosen. Without a choice — or when the
 * chosen one has lost its credentials — SwiftQom is used, then Pindo, and with
 * neither configured messages are logged and reported as sent. That default is
 * deliberate — it lets the whole flow be built, demonstrated and tested before
 * anyone has credentials, and it means a developer running this locally cannot
 * accidentally text a real parent.
 *
 * The consequence is that an unconfigured *production* deployment quietly
 * logs instead of sending — and, by product decision, nothing in the UI says
 * so. A deployment must set SWIFTQOM_API_KEY and SWIFTQOM_SENDER_ID, and for
 * the backup PINDO_API_TOKEN and PINDO_SENDER_ID.
 */

/**
 * No `checkDelivery`: nothing left the building, and its messages carry no
 * provider id to ask about.
 */
function createLogProvider(): SmsProvider {
  return {
    name: "log",
    async send({ to, body }) {
      console.info(`[sms:log] to=${to} body=${JSON.stringify(body)}`);

      return { ok: true, providerMessageId: null, providerStatus: null };
    },
  };
}

/** The real providers with credentials on this server, in fallback order. */
export function configuredProviders(env: Record<string, string | undefined> = process.env) {
  const configured: SmsProviderKind[] = [];

  if (env.SWIFTQOM_API_KEY) configured.push(SmsProviderKind.SWIFTQOM);
  if (env.PINDO_API_TOKEN && env.PINDO_SENDER_ID) configured.push(SmsProviderKind.PINDO);

  return configured;
}

export function isSmsConfigured() {
  return configuredProviders().length > 0;
}

/** Pure: the chosen provider if it can send, else the first configured, else the log. */
export function pickProvider(
  chosen: SmsProviderKind | null,
  configured: SmsProviderKind[],
): SmsProviderKind {
  if (chosen && configured.includes(chosen)) return chosen;

  return configured[0] ?? SmsProviderKind.LOG;
}

/** The provider new messages go through, read once per send or broadcast. */
export async function getActiveSmsProviderKind(db: PrismaClient): Promise<SmsProviderKind> {
  const setting = await db.smsProviderSetting.findUnique({
    where: { id: 1 },
    select: { provider: true },
  });

  return pickProvider(setting?.provider ?? null, configuredProviders());
}

/**
 * The driver for a provider — the active one for a new message, the message's
 * own for a delivery check or a delivery report.
 */
export function getSmsProviderFor(kind: SmsProviderKind): SmsProvider {
  switch (kind) {
    case SmsProviderKind.SWIFTQOM:
      return createSwiftQomProvider();
    case SmsProviderKind.PINDO:
      return createPindoProvider();
    default:
      return createLogProvider();
  }
}

/** How a provider is named on screen. */
export const SMS_PROVIDER_LABELS: Record<SmsProviderKind, string> = {
  [SmsProviderKind.SWIFTQOM]: "SwiftQom",
  [SmsProviderKind.PINDO]: "Pindo",
  [SmsProviderKind.LOG]: "Not sending (log only)",
};
