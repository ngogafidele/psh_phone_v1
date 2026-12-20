import { PrismaPg } from "@prisma/adapter-pg";

// Relative rather than the "@/" alias so the stale-client guard below can be
// exercised by the verification script, which runs under plain node.
import { TRANSACTION_OPTIONS } from "./constants.ts";
import { PrismaClient } from "./generated/prisma/client.ts";

// Prisma 7 requires an explicit driver adapter — there is no built-in engine
// binary any more, so `new PrismaClient()` on its own cannot connect.
//
// The client is cached on globalThis because Next.js tears down and re-evaluates
// modules on every hot reload in development; without this, each reload would
// open a fresh connection pool and exhaust the database.

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Add it to .env before starting the app.",
    );
  }

  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    transactionOptions: TRANSACTION_OPTIONS,
    log:
      process.env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"],
  });
}

/**
 * Reuse the cached client only if it was built from the *current* generated
 * code.
 *
 * `prisma generate` rewrites lib/generated/prisma, which makes `PrismaClient` a
 * brand-new class object. A client cached from before that regeneration is an
 * instance of the previous class and is missing any models the schema has
 * gained since — which surfaces as `prisma.someNewModel` being `undefined`
 * rather than as an error, so it is easy to misread as a stale dev server.
 *
 * The check compares constructor identity, not `instanceof`: Prisma 7 hands
 * back a Proxy, so `client instanceof PrismaClient` is false even for a client
 * that was just created. `constructor === PrismaClient` is true for a current
 * client and false for one built by a previous generate, which is exactly the
 * distinction needed — using `instanceof` here would rebuild the client on
 * every hot reload and churn through connection pools.
 */
function resolveClient(): PrismaClient {
  const cached = globalForPrisma.prisma;

  if (!cached) {
    return createPrismaClient();
  }

  if (cached.constructor === PrismaClient) {
    return cached;
  }

  // Stale client from a previous generate: release its pool and start again.
  void cached.$disconnect().catch(() => {});

  return createPrismaClient();
}

export const prisma = resolveClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
