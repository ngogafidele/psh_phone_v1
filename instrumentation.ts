import * as Sentry from "@sentry/nextjs";

/**
 * Runs once when the server starts. Starts Sentry first
 * (`sentry.server.config.ts`; off without NEXT_PUBLIC_SENTRY_DSN), so that the
 * sweep's failures are reported too. Then starts the automatic SMS delivery
 * check (`lib/messaging/delivery-sweep.ts`) on a production server that sends
 * SMS, unless `SMS_DELIVERY_SWEEP=off` (the testing server, which shares the
 * SwiftQom account). On every production server it also deletes support
 * messages past their 7 days, daily (`lib/support-cleanup.ts`), and where
 * email is set up it emails about support messages left waiting, checking
 * only after a message is saved (`lib/support-alerts.ts`; off with
 * `SUPPORT_EMAILS=off`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  await import("./sentry.server.config");

  const { startSupportCleanup, supportCleanupEnabled } = await import("@/lib/support-cleanup");

  if (supportCleanupEnabled(process.env)) {
    const [{ prisma }, { privateImageStorage }] = await Promise.all([
      import("@/lib/db"),
      import("@/lib/cloudinary"),
    ]);

    startSupportCleanup(prisma, privateImageStorage);
  }

  const { startSupportAlerts, supportAlertsEnabled } = await import("@/lib/support-alerts");

  if (supportAlertsEnabled(process.env)) {
    const [{ prisma }, { getEmailProvider }] = await Promise.all([
      import("@/lib/db"),
      import("@/lib/email"),
    ]);

    startSupportAlerts(prisma, getEmailProvider(), process.env.NEXTAUTH_URL!);
  }

  const { deliverySweepEnabled, startDeliverySweep } = await import(
    "@/lib/messaging/delivery-sweep"
  );

  if (!deliverySweepEnabled(process.env)) return;

  const [{ prisma }, { checkSmsDelivery }] = await Promise.all([
    import("@/lib/db"),
    import("@/lib/messaging/delivery"),
  ]);

  startDeliverySweep(prisma, checkSmsDelivery);
}

/** Errors thrown while rendering pages, in Server Actions and in Route Handlers. */
export const onRequestError = Sentry.captureRequestError;
