import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { PrismaClient } from "../../lib/generated/prisma/client.ts";
import { SmsProviderKind } from "../../lib/generated/prisma/enums.ts";
import {
  CHECKS_PER_TICK,
  CHECK_AFTER_MS,
  LOOK_BACK_MS,
  PINDO_FIRST_CHECK_MS,
  PINDO_RECHECK_MS,
  deliverySweepEnabled,
  nextCheckAt,
  sweepDeliveries,
  type CheckOne,
} from "../../lib/messaging/delivery-sweep.ts";

const NOW = new Date("2026-10-30T10:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);

type Row = {
  id: string;
  schoolId: string;
  provider: SmsProviderKind;
  sentAt: Date;
  statusCheckedAt: Date | null;
  settled?: boolean;
};

const swift = (id: string, sentAt: Date, schoolId = "s"): Row => ({
  id,
  schoolId,
  provider: SmsProviderKind.SWIFTQOM,
  sentAt,
  statusCheckedAt: null,
});

const pindo = (id: string, sentAt: Date, statusCheckedAt: Date | null = null): Row => ({
  id,
  schoolId: "s",
  provider: SmsProviderKind.PINDO,
  sentAt,
  statusCheckedAt,
});

/**
 * Stands in for the two queries: the due ones (by `take`), and every one still
 * waiting (by its `select`). What is due follows `nextCheckAt`, whose own
 * rules are tested below and against the real query in
 * `prisma/verify-delivery-sweep.mts`.
 */
function fakeDb(rows: Row[], now = NOW) {
  const awaiting = () =>
    rows.filter(
      (row) =>
        !row.settled &&
        row.sentAt.getTime() >= now.getTime() - LOOK_BACK_MS &&
        nextCheckAt(row) !== null,
    );

  const db = {
    smsMessage: {
      async findMany(args: { take: number; select: Record<string, boolean> }) {
        if (args.select.provider) return awaiting();

        return awaiting()
          .filter((row) => nextCheckAt(row)!.getTime() <= now.getTime())
          .sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime())
          .slice(0, args.take);
      },
    },
  } as unknown as PrismaClient;

  return db;
}

/** Records each check as checkSmsDelivery would: checked now, settled if told. */
function recordingCheck(
  rows: Row[],
  answer: (id: string) => Awaited<ReturnType<CheckOne>> | Error | "still-sent" = () => ({ ok: true }),
) {
  const calls: string[] = [];

  const check: CheckOne = async (_schoolId, id) => {
    calls.push(id);
    const result = answer(id);
    if (result instanceof Error) throw result;

    const row = rows.find((candidate) => candidate.id === id)!;
    row.statusCheckedAt = NOW;
    if (result !== "still-sent" && result.ok) row.settled = true;

    return result === "still-sent" ? { ok: true } : result;
  };

  return { check, calls };
}

describe("nextCheckAt", () => {
  test("SwiftQom: a minute after sending, once", () => {
    const row = swift("m", ago(0));
    assert.equal(nextCheckAt(row)!.getTime(), NOW.getTime() + CHECK_AFTER_MS);
    assert.equal(nextCheckAt({ ...row, statusCheckedAt: NOW }), null);
  });

  test("Pindo: ten minutes after sending, then an hour after the last check", () => {
    assert.equal(nextCheckAt(pindo("m", ago(0)))!.getTime(), NOW.getTime() + PINDO_FIRST_CHECK_MS);
    assert.equal(
      nextCheckAt(pindo("m", ago(60 * 60_000), ago(5 * 60_000)))!.getTime(),
      NOW.getTime() - 5 * 60_000 + PINDO_RECHECK_MS,
    );
  });

  test("Pindo: a check pressed early does not bring the first one forward", () => {
    assert.equal(
      nextCheckAt(pindo("m", ago(60_000), ago(30_000)))!.getTime(),
      NOW.getTime() - 30_000 + PINDO_RECHECK_MS,
    );
  });
});

describe("sweepDeliveries", () => {
  test("checks a SwiftQom message only once it is a minute old", async () => {
    const rows = [
      swift("old", ago(CHECK_AFTER_MS + 1)),
      swift("exact", ago(CHECK_AFTER_MS)),
      swift("young", ago(CHECK_AFTER_MS - 1_000)),
    ];
    const { check, calls } = recordingCheck(rows);

    const result = await sweepDeliveries(fakeDb(rows), check, NOW);

    assert.deepEqual(calls, ["old", "exact"]);
    assert.equal(result.idle, false);
    assert.equal(result.nextCheckAt!.getTime(), NOW.getTime() + 1_000);
  });

  test("leaves a Pindo message to its webhook for ten minutes", async () => {
    const rows = [pindo("fresh", ago(9 * 60_000)), pindo("due", ago(11 * 60_000))];
    const { check, calls } = recordingCheck(rows);

    const result = await sweepDeliveries(fakeDb(rows), check, NOW);

    assert.deepEqual(calls, ["due"]);
    assert.equal(result.nextCheckAt!.getTime(), NOW.getTime() + 60_000);
  });

  test("asks a Pindo message still ACCEPTED again an hour later, and sleeps until then", async () => {
    const rows = [pindo("waiting", ago(30 * 60_000))];
    const { check, calls } = recordingCheck(rows, () => "still-sent");

    const result = await sweepDeliveries(fakeDb(rows), check, NOW);

    assert.deepEqual(calls, ["waiting"]);
    assert.equal(result.idle, false);
    assert.equal(result.nextCheckAt!.getTime(), NOW.getTime() + PINDO_RECHECK_MS);
  });

  test("checks at most a tick's worth, oldest first, and stays due for the rest", async () => {
    const rows = Array.from({ length: 5 }, (_, i) => swift(`m${i}`, ago(10 * 60_000 - i * 1_000)));
    const { check, calls } = recordingCheck(rows);

    const result = await sweepDeliveries(fakeDb(rows.toReversed()), check, NOW);

    assert.deepEqual(calls, rows.slice(0, CHECKS_PER_TICK).map((row) => row.id));
    assert.equal(result.idle, false);
    assert.ok(result.nextCheckAt!.getTime() <= NOW.getTime());
  });

  test("is idle when every waiting message was checked", async () => {
    const rows = [swift("only", ago(5 * 60_000))];
    const { check } = recordingCheck(rows);

    assert.deepEqual(await sweepDeliveries(fakeDb(rows), check, NOW), {
      checked: 1,
      idle: true,
      nextCheckAt: null,
    });
  });

  test("is idle with nothing waiting, and asks nothing", async () => {
    const { check, calls } = recordingCheck([]);

    assert.deepEqual(await sweepDeliveries(fakeDb([]), check, NOW), {
      checked: 0,
      idle: true,
      nextCheckAt: null,
    });
    assert.equal(calls.length, 0);
  });

  test("a SwiftQom error still counts as checked: it is not asked again", async () => {
    const rows = [swift("refused", ago(5 * 60_000))];
    const { check } = recordingCheck(rows, () => ({ ok: false, error: "SwiftQom has no record" }));

    const result = await sweepDeliveries(fakeDb(rows), check, NOW);

    assert.equal(result.idle, true);
  });

  test("a check that throws stays due and goes on to the next", async () => {
    const rows = [swift("broken", ago(5 * 60_000)), swift("fine", ago(4 * 60_000))];
    // The check throws before recording anything.
    const { check, calls } = recordingCheck(rows, (id) =>
      id === "broken" ? new Error("ETIMEDOUT") : { ok: true },
    );

    const result = await sweepDeliveries(fakeDb(rows), check, NOW);

    assert.deepEqual(calls, ["broken", "fine"]);
    assert.equal(result.idle, false);
    assert.ok(result.nextCheckAt!.getTime() <= NOW.getTime());
  });

  test("passes each message's own school to the check", async () => {
    const rows = [swift("m", ago(5 * 60_000), "school-b")];
    const schools: string[] = [];

    await sweepDeliveries(
      fakeDb(rows),
      async (schoolId) => {
        schools.push(schoolId);
        return { ok: true };
      },
      NOW,
    );

    assert.deepEqual(schools, ["school-b"]);
  });
});

describe("deliverySweepEnabled", () => {
  const production = { NODE_ENV: "production", SWIFTQOM_API_KEY: "key" };

  test("runs on a production server that sends SMS", () => {
    assert.equal(deliverySweepEnabled(production), true);
    assert.equal(deliverySweepEnabled({ NODE_ENV: "production", PINDO_API_TOKEN: "token" }), true);
  });

  test("not when switched off on this server", () => {
    assert.equal(deliverySweepEnabled({ ...production, SMS_DELIVERY_SWEEP: "off" }), false);
  });

  test("not without a provider, in development, or during a build", () => {
    assert.equal(deliverySweepEnabled({ NODE_ENV: "production" }), false);
    assert.equal(deliverySweepEnabled({ ...production, NODE_ENV: "development" }), false);
    assert.equal(
      deliverySweepEnabled({ ...production, NEXT_PHASE: "phase-production-build" }),
      false,
    );
  });
});
