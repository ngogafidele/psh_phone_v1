/**
 * Runs `next build` from the project folder as the disk spells it.
 *
 * Windows ignores letter case in paths, but Node's module cache does not. With
 * the project opened as `d:\ngoga\…` while the folder is `D:\Ngoga\…`, a build
 * loaded Next's internals twice, under both spellings, and prerendering every
 * static page failed with "InvariantError: Expected workStore to be
 * initialized. This is a bug in Next.js." (found 2026-11-03). Started from the
 * true spelling, it builds. On Linux the path is already exact, so this
 * changes nothing on the servers.
 *
 *   npm run build      # prisma generate, then this
 */

import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";

const cwd = realpathSync.native(process.cwd());
const next = createRequire(`${cwd}/package.json`).resolve("next/dist/bin/next");

const result = spawnSync(process.execPath, [next, "build", ...process.argv.slice(2)], {
  cwd,
  stdio: "inherit",
  // INIT_CWD is npm's copy of the path as it was typed.
  env: { ...process.env, INIT_CWD: cwd, PWD: cwd },
});

process.exit(result.status ?? 1);
