import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { isNextErrorLog, reportConsoleErrors, type ConsoleReporter } from "../../lib/sentry-console.ts";

function setUp() {
  const written: unknown[][] = [];
  const reports: Array<{ kind: "exception" | "message"; value: unknown; args: unknown[] }> = [];
  const target = { error: (...args: unknown[]) => void written.push(args) };
  const reporter: ConsoleReporter = {
    captureException: (error, context) => reports.push({ kind: "exception", value: error, args: context.extra.arguments }),
    captureMessage: (message, context) => reports.push({ kind: "message", value: message, args: context.extra.arguments }),
  };
  reportConsoleErrors(reporter, target);
  return { target, written, reports };
}

describe("isNextErrorLog", () => {
  test("is Next's log of a thrown error, coloured or not", () => {
    assert.equal(isNextErrorLog(["⨯", new Error("x")]), true);
    assert.equal(isNextErrorLog(["\u001b[31m\u001b[1m⨯\u001b[22m\u001b[39m", new Error("x")]), true);
  });

  test("is not a log without an error, or one of the app's own", () => {
    assert.equal(isNextErrorLog(["⨯ Failed to start server"]), false);
    assert.equal(isNextErrorLog(["[sms:delivery-sweep] tick failed", new Error("x")]), false);
    assert.equal(isNextErrorLog([]), false);
  });
});

describe("reportConsoleErrors", () => {
  test("still writes every line", () => {
    const { target, written } = setUp();
    target.error("⨯", new Error("thrown"));
    target.error("[cloudinary] upload failed");
    assert.equal(written.length, 2);
  });

  test("reports a logged error with the line's arguments", () => {
    const { target, reports } = setUp();
    const error = new Error("timeout");
    target.error("[sms:delivery-sweep] tick failed", error);
    assert.deepEqual(reports, [
      { kind: "exception", value: error, args: ["[sms:delivery-sweep] tick failed", error] },
    ]);
  });

  test("reports a line without an error as a message", () => {
    const { target, reports } = setUp();
    target.error("[cloudinary] s1/photo: HTTP", 404, { retry: false });
    assert.equal(reports[0]?.kind, "message");
    assert.equal(reports[0]?.value, '[cloudinary] s1/photo: HTTP 404 {"retry":false}');
  });

  test("skips Next's log of a thrown error, which onRequestError reports with its route", () => {
    const { target, reports } = setUp();
    target.error("⨯", new Error("thrown"));
    assert.equal(reports.length, 0);
  });

  test("a failing reporter neither throws nor loops", () => {
    const written: unknown[][] = [];
    const target = { error: (...args: unknown[]) => void written.push(args) };
    reportConsoleErrors(
      {
        captureException: () => {
          target.error("reporter failed");
          throw new Error("boom");
        },
        captureMessage: () => undefined,
      },
      target,
    );
    assert.doesNotThrow(() => target.error("x", new Error("y")));
    assert.equal(written.length, 2);
  });
});
