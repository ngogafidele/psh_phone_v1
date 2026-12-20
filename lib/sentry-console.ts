/**
 * Reports the server's console.error calls to Sentry (sentry.server.config.ts).
 *
 * Many failures are caught and logged rather than thrown — the SMS delivery
 * sweep, broadcasts, Check all, the Pindo webhook, Cloudinary, emails — so
 * their console.error calls are what tells anyone they happened. Warnings and
 * info are not reported.
 *
 * This replaces Sentry's captureConsoleIntegration for one reason: Next logs
 * every error a request throws as `console.error("⨯", error)`, before
 * `onRequestError` (instrumentation.ts) reports the same error with its route.
 * Sentry reports an error object only once, so capturing the log would leave
 * the report without its route. Such logs are skipped here: the error is
 * reported anyway, by onRequestError or by Sentry's uncaught-error handler.
 */

type CaptureContext = { level: "error"; extra: { arguments: unknown[] } };

export type ConsoleReporter = {
  captureException(error: unknown, context: CaptureContext): unknown;
  captureMessage(message: string, context: CaptureContext): unknown;
};

const ANSI = /\u001b\[[0-9;]*m/g;

/** Next's own log of an error a request threw: "⨯" (perhaps coloured), then the error. */
export function isNextErrorLog(args: readonly unknown[]): boolean {
  return (
    typeof args[0] === "string" &&
    args[0].replace(ANSI, "").trim() === "⨯" &&
    args.some((arg) => arg instanceof Error)
  );
}

function describe(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
  try {
    return JSON.stringify(arg) ?? String(arg);
  } catch {
    return String(arg);
  }
}

export function reportConsoleErrors(reporter: ConsoleReporter, target: Pick<Console, "error"> = console): void {
  const original = target.error.bind(target);
  let reporting = false;

  target.error = (...args: unknown[]) => {
    original(...args);
    // Never report from inside a report: a failure there must not loop.
    if (reporting || isNextErrorLog(args)) return;

    reporting = true;
    try {
      const context: CaptureContext = { level: "error", extra: { arguments: args } };
      const error = args.find((arg) => arg instanceof Error);
      if (error) {
        reporter.captureException(error, context);
      } else {
        reporter.captureMessage(args.map(describe).join(" "), context);
      }
    } catch {
      // Reporting is best effort; the log line above is already written.
    } finally {
      reporting = false;
    }
  };
}
