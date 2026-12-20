/**
 * Guards against the stale-Prisma-client bug.
 *
 * lib/db.ts caches the client on globalThis so it survives hot reloads. If
 * `prisma generate` rewrites the client while the dev server is running, the
 * cached instance belongs to the PREVIOUS class and silently lacks any model
 * the schema has gained since — `prisma.staffMember` comes back `undefined`
 * rather than throwing, which reads like a stale dev server rather than a bug.
 *
 *   node prisma/verify-db-client.mts
 */

import { PrismaClient } from "../lib/generated/prisma/client.ts";

process.loadEnvFile(".env");

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

const globalForPrisma = globalThis as unknown as { prisma?: unknown };

// Stand in for a client cached before the staff models existed: a plain object
// that is not an instance of the current PrismaClient class.
let disconnected = false;
globalForPrisma.prisma = {
  $disconnect: async () => {
    disconnected = true;
  },
  student: {},
  // note: no `staffMember`
};

const { prisma } = await import("../lib/db.ts");

console.log("\nStale cached client");

// Prisma 7 returns a Proxy, so identity is checked by constructor, not
// instanceof — which is false even for a client created a moment ago.
ok(
  "a cached client from an older generate is discarded",
  prisma.constructor === PrismaClient,
);
ok("the discarded client's pool is released", disconnected);
ok(
  "the replacement exposes models the stale one lacked",
  typeof (prisma as unknown as Record<string, unknown>).staffMember === "object",
);
ok(
  "the replacement is what gets cached going forward",
  globalForPrisma.prisma === prisma,
);

console.log("\nHealthy cached client");

const cached = globalForPrisma.prisma;
const second = await import("../lib/db.ts");
ok("a current client is reused, not rebuilt", second.prisma === cached);

await prisma.$disconnect();

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
