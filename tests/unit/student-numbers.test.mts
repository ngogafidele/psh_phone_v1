import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { PrismaClient } from "../../lib/generated/prisma/client.ts";
import {
  formatStudentNumber,
  highestIssuedSequence,
} from "../../lib/student-numbers.ts";

describe("formatStudentNumber", () => {
  test("prefix, year and a four-digit sequence, unseparated", () => {
    assert.equal(formatStudentNumber("KHA", 2026, 1), "KHA20260001");
    assert.equal(formatStudentNumber("KHA", 2026, 9999), "KHA20269999");
  });

  test("widens past 9999 rather than truncating", () => {
    assert.equal(formatStudentNumber("KHA", 2026, 10000), "KHA202610000");
  });
});

/**
 * `highestIssuedSequence` only calls `db.student.findMany`, so a stand-in with
 * that one method is enough — no database involved.
 */
function fakeDb(studentNumbers: string[]) {
  const calls: unknown[] = [];

  const db = {
    student: {
      findMany: async (args: unknown) => {
        calls.push(args);
        return studentNumbers.map((studentNumber) => ({ studentNumber }));
      },
    },
  } as unknown as PrismaClient;

  return { db, calls };
}

describe("highestIssuedSequence", () => {
  const stem = { prefix: "KHA", startYear: 2026 };

  test("is 0 when nothing has been issued under the stem", async () => {
    const { db } = fakeDb([]);

    assert.equal(await highestIssuedSequence(db, "school-1", stem), 0);
  });

  test("asks only for this school's numbers under this stem", async () => {
    const { db, calls } = fakeDb([]);

    await highestIssuedSequence(db, "school-1", stem);

    assert.deepEqual(calls, [
      {
        where: { schoolId: "school-1", studentNumber: { startsWith: "KHA2026" } },
        select: { studentNumber: true },
      },
    ]);
  });

  test("compares numerically, so a legacy 3-digit tail still counts", async () => {
    const { db } = fakeDb(["KHA20260007", "KHA2026024", "KHA20260019"]);

    assert.equal(await highestIssuedSequence(db, "school-1", stem), 24);
  });

  test("ignores a number whose tail is not a sequence", async () => {
    const { db } = fakeDb(["KHA20260003", "KHA2026abcd"]);

    assert.equal(await highestIssuedSequence(db, "school-1", stem), 3);
  });
});
