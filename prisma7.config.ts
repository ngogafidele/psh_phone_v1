import { defineConfig, env } from "prisma/config";

// Prisma 7 no longer loads .env automatically, and the datasource URL has moved
// out of schema.prisma into this file. Node's built-in loader is used here
// rather than `dotenv` so the project does not depend on a package that is only
// present transitively. Next.js loads .env into process.env on its own at
// runtime, so this matters only for CLI commands (migrate / generate / db seed).
try {
  process.loadEnvFile(".env");
} catch {
  // No .env on disk (e.g. CI with real environment variables) — fall through
  // and let env() below fail loudly if DATABASE_URL genuinely is not set.
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.mts",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
