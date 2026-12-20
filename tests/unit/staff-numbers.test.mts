import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { PrismaClient } from "../../lib/generated/prisma/client.ts";
import {
  formatStaffNumber,
  highestIssuedStaffSequence,
} from "../../lib/staff-numbers.ts";

describe("formatStaffNumber", () => {
  test("prefix, STF marker and a four-digit sequence, as the seed issues them", () => {
    assert.equal(formatStaffNumber("KHA", 1), "KHA-STF-0001");
    assert.equal(formatStaffNumber("KHA", 9999), "KHA-STF-9999");
  });

  test("widens past 9999 rather than truncating", () => {
    assert.equal(formatStaffNumber("KHA", 10000), "KHA-STF-10000");
  });
});

/** `highestIssuedStaffSequence` only calls `db.staffMember.findMany`. */
function fakeDb(staffNumbers: string[]) {
  const calls: unknown[] = [];

  const db = {
    staffMember: {
      findMany: async (args: unknown) => {
        calls.push(args);
        return staffNumbers.map((staffNumber) => ({ staffNumber }));
      },
    },
  } as unknown as PrismaClient;

  return { db, calls };
}

describe("highestIssuedStaffSequence", () => {
  test("is 0 when nothing has been issued", async () => {
    const { db } = fakeDb([]);

    assert.equal(await highestIssuedStaffSequence(db, "school-1", "KHA"), 0);
  });

  test("asks only for this school's numbers under this prefix", async () => {
    const { db, calls } = fakeDb([]);

    await highestIssuedStaffSequence(db, "school-1", "KHA");

    assert.deepEqual(calls, [
      {
        where: { schoolId: "school-1", staffNumber: { startsWith: "KHA-STF-" } },
        select: { staffNumber: true },
      },
    ]);
  });

  test("compares numerically and ignores tails that are not a sequence", async () => {
    const { db } = fakeDb(["KHA-STF-0007", "KHA-STF-012", "KHA-STF-abcd"]);

    assert.equal(await highestIssuedStaffSequence(db, "school-1", "KHA"), 12);
  });
});
