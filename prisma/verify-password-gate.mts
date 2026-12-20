/**
 * The temporary-password gate.
 *
 * An account created with a temporary password carries `mustChangePassword`
 * until it sets its own. These checks cover the data side of that; the HTTP
 * side (every route redirecting to /change-password) is asserted in
 * scripts/check-authz.sh.
 *
 * Runs against a throwaway account and removes it again, on entry and exit.
 *
 *   node prisma/verify-password-gate.mts
 */

import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SystemRole } from "../lib/generated/prisma/enums.ts";
import { changePasswordSchema } from "../lib/schemas/auth.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(
    `  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`,
  );
  if (condition) pass += 1;
  else fail += 1;
}

const EMAIL = "zz-gate-verify@example.invalid";

async function removeVerificationData() {
  await prisma.user.deleteMany({ where: { email: EMAIL } });
}

await removeVerificationData();

console.log("\nDefaults");

const existing = await prisma.user.findFirst({
  where: { email: "admin@kigaliheights.demo" },
  select: { mustChangePassword: true },
});
ok(
  "seeded accounts are not gated",
  existing?.mustChangePassword === false,
);

const TEMP = "Temporary-Password-123";

const created = await prisma.user.create({
  data: {
    email: EMAIL,
    name: "Gate Verify",
    passwordHash: await bcrypt.hash(TEMP, 10),
    systemRole: SystemRole.USER,
    mustChangePassword: true,
  },
  select: { id: true, mustChangePassword: true, passwordHash: true },
});

ok("an account can be issued a temporary password", created.mustChangePassword);
ok(
  "the temporary password authenticates",
  await bcrypt.compare(TEMP, created.passwordHash),
);

console.log("\nForm rules");

function rejectsOn(input: Record<string, unknown>, field: string) {
  const result = changePasswordSchema.safeParse(input);
  if (result.success) return false;
  return Object.keys(result.error.flatten().fieldErrors).includes(field);
}

const good = {
  currentPassword: TEMP,
  newPassword: "a-much-longer-passphrase",
  confirmPassword: "a-much-longer-passphrase",
};

ok("a valid change is accepted", changePasswordSchema.safeParse(good).success);
ok(
  "a short new password is rejected",
  rejectsOn({ ...good, newPassword: "short", confirmPassword: "short" }, "newPassword"),
);
ok(
  "a mismatched confirmation is rejected",
  rejectsOn({ ...good, confirmPassword: "something-else-entirely" }, "confirmPassword"),
);
ok(
  "reusing the current password is rejected",
  rejectsOn(
    { currentPassword: TEMP, newPassword: TEMP, confirmPassword: TEMP },
    "newPassword",
  ),
);
ok(
  "the current password is required",
  rejectsOn({ ...good, currentPassword: "" }, "currentPassword"),
);

console.log("\nClearing the flag");

const NEW = "a-much-longer-passphrase";

await prisma.user.update({
  where: { id: created.id },
  data: {
    passwordHash: await bcrypt.hash(NEW, 10),
    mustChangePassword: false,
  },
});

const after = await prisma.user.findUniqueOrThrow({
  where: { id: created.id },
  select: { mustChangePassword: true, passwordHash: true },
});

ok("the flag is cleared once a password is set", after.mustChangePassword === false);
ok("the new password authenticates", await bcrypt.compare(NEW, after.passwordHash));
ok(
  "the temporary password no longer works",
  !(await bcrypt.compare(TEMP, after.passwordHash)),
);

console.log("\nCleaning up");
await removeVerificationData();
ok(
  "verification account removed",
  (await prisma.user.count({ where: { email: EMAIL } })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
