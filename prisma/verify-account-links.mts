/**
 * Data-layer checks for account links (lib/account-links.ts — the exact code
 * the actions run).
 *
 * On two accounts of its own: a link is issued with a readable copy only under
 * SETUP_LINK_KEY; opening it changes nothing; it sets the password once and
 * erases its copy; a new link revokes the old; expired links, deactivated
 * accounts, tampered copies and a wrong key are refused; two submissions or
 * two issues at the same moment leave exactly one outcome; and the database's
 * own constraints hold without the code.
 *
 * Everything it creates, it removes again, on entry as well as exit.
 *
 *   node prisma/verify-account-links.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import {
  ACCOUNT_LINK_LIFETIME_MS,
  ACCOUNT_LINK_PATH,
  decryptToken,
  findOpenAccountLink,
  hashToken,
  issueAccountLink,
  issuePasswordResetLink,
  redeemAccountLink,
} from "../lib/account-links.ts";
import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { emailAccountLink } from "../lib/email/account-link-email.ts";
import { walletBalance } from "../lib/messaging/wallet.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { AccountLinkPurpose, SmsProviderKind } from "../lib/generated/prisma/enums.ts";

process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARKER = "zz-verify-links";
const ISSUER_EMAIL = `${MARKER}-issuer@verify.invalid`;
const HOLDER_EMAIL = `${MARKER}-holder@verify.invalid`;
const TAKEN = "zz_verify_taken";
const HOLDER_USERNAME = "zz_verify_holder";
const OLD_STYLE_EMAIL = `${MARKER}-old-style@verify.invalid`;
const CHOSEN_EMAIL = `${MARKER}-chosen@verify.invalid`;

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function removeVerificationData() {
  for (let attempt = 1; ; attempt++) {
    try {
      // By name too: one fixture ends with no email, only a phone.
      const users = {
        OR: [{ email: { startsWith: MARKER } }, { name: { startsWith: "ZZ Verify" } }],
      };
      // issuedBy and requestedBy are RESTRICT, so emails and links go before
      // the accounts.
      await prisma.accountLinkEmail.deleteMany({ where: { requestedBy: users } });
      // An account-link SMS holds its link (RESTRICT): it goes first.
      await prisma.smsMessage.deleteMany({
        where: { accountLink: { OR: [{ user: users }, { issuedBy: users }] } },
      });
      await prisma.smsMessage.deleteMany({ where: { body: { startsWith: MARKER } } });
      await prisma.accountLink.deleteMany({
        where: { OR: [{ user: users }, { issuedBy: users }] },
      });
      await prisma.user.deleteMany({ where: users });
      return;
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

async function rejects(write: () => Promise<unknown>) {
  try {
    await write();
    return false;
  } catch {
    return true;
  }
}

const tokenOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);
const openLinks = (userId: string) =>
  prisma.accountLink.count({ where: { userId, usedAt: null, revokedAt: null } });

await removeVerificationData();

const issuer = await prisma.user.create({
  data: { email: ISSUER_EMAIL, name: "ZZ Verify Issuer", passwordHash: "unusable" },
});
const holder = await prisma.user.create({
  data: {
    email: HOLDER_EMAIL,
    name: "ZZ Verify Holder",
    passwordHash: "unusable",
    mustChangePassword: true,
  },
});
const issue = (purpose: AccountLinkPurpose = AccountLinkPurpose.SETUP, now?: Date) =>
  issueAccountLink(prisma, { userId: holder.id, purpose, issuedById: issuer.id, now });

console.log("Issuing");

const before = Date.now();
const first = await issue();
const firstToken = tokenOf(first.url);
const firstRow = await prisma.accountLink.findUniqueOrThrow({
  where: { tokenHash: hashToken(firstToken) },
});

ok(
  "the address is built from NEXTAUTH_URL",
  first.url === new URL(`${ACCOUNT_LINK_PATH}/${firstToken}`, process.env.NEXTAUTH_URL).toString(),
  first.url.replace(firstToken, "<link>"),
);
ok(
  "it expires 72 hours after it is issued",
  Math.abs(first.expiresAt.getTime() - before - ACCOUNT_LINK_LIFETIME_MS) < 60_000,
);
ok("the link itself is not stored", !JSON.stringify(firstRow).includes(firstToken));
ok("its stored copy reads back as the link", decryptToken(firstRow.tokenEncrypted) === firstToken);
ok("the issuer is recorded", firstRow.issuedById === issuer.id);

console.log("\nOpening");

const opened = await findOpenAccountLink(prisma, firstToken);
ok(
  "an open link shows who it is for and why",
  opened?.userName === holder.name && opened?.purpose === AccountLinkPurpose.SETUP,
);
const afterOpen = await prisma.accountLink.findUniqueOrThrow({ where: { id: firstRow.id } });
ok("opening it uses nothing", afterOpen.usedAt === null && afterOpen.tokenEncrypted !== null);
ok("a malformed link is refused", (await findOpenAccountLink(prisma, "not-a-link")) === null);
ok(
  "a well-formed unknown link is refused",
  (await findOpenAccountLink(prisma, "A".repeat(43))) === null,
);

console.log("\nIssuing again");

const second = await issue(AccountLinkPurpose.RESET);
const secondToken = tokenOf(second.url);
const revoked = await prisma.accountLink.findUniqueOrThrow({ where: { id: firstRow.id } });

ok("the old link is revoked", revoked.revokedAt !== null);
ok("and its copy erased", revoked.tokenEncrypted === null);
ok("the old link no longer opens", (await findOpenAccountLink(prisma, firstToken)) === null);
ok(
  "nor sets a password",
  !(await redeemAccountLink(prisma, { token: firstToken, passwordHash: "old-link" })).ok,
);
ok("one link is open", (await openLinks(holder.id)) === 1);

// Changed 2026-10-22: an account with an email signs in with it and is asked
// for nothing; only an account with neither a username nor an email chooses
// one of the two.
console.log("\nAn account with an email");

const pending = await findOpenAccountLink(prisma, secondToken);
ok(
  "is asked for no username, and shown its email as the sign-in name",
  pending?.choosesSignInName === false && pending.signInName === HOLDER_EMAIL,
);

console.log("\nAn account with only a phone chooses a username or an email");

const phoneOnly = (name: string, phone: string) =>
  prisma.user.create({
    data: { name, phone, passwordHash: "unusable", mustChangePassword: true },
  });
const chooser = await phoneOnly("ZZ Verify Chooser", "+250788000001");
const chooserToken = tokenOf(
  (await issueAccountLink(prisma, { userId: chooser.id, purpose: AccountLinkPurpose.SETUP, issuedById: issuer.id })).url,
);

const asked = await findOpenAccountLink(prisma, chooserToken);
ok(
  "is asked to choose, and shown no sign-in name",
  asked?.choosesSignInName === true && asked.signInName === null,
);

const missing = await redeemAccountLink(prisma, { token: chooserToken, passwordHash: "no-name" });
ok(
  "without one nothing is written, and the link stays open",
  !missing.ok && missing.reason === "sign-in-name-required" && (await openLinks(chooser.id)) === 1,
);

await prisma.user.update({ where: { id: issuer.id }, data: { username: TAKEN } });
const clash = await redeemAccountLink(prisma, {
  token: chooserToken,
  passwordHash: "clash",
  signInName: TAKEN,
});
const afterClash = await prisma.user.findUniqueOrThrow({ where: { id: chooser.id } });
ok(
  "a username already taken is refused, rolling back the password and the link",
  !clash.ok &&
    clash.reason === "username-taken" &&
    afterClash.passwordHash === "unusable" &&
    afterClash.username === null &&
    (await findOpenAccountLink(prisma, chooserToken)) !== null,
);

const emailClash = await redeemAccountLink(prisma, {
  token: chooserToken,
  passwordHash: "clash",
  signInName: ISSUER_EMAIL,
});
const afterEmailClash = await prisma.user.findUniqueOrThrow({ where: { id: chooser.id } });
ok(
  "an email another account holds is refused, rolling back the password and the link",
  !emailClash.ok &&
    emailClash.reason === "email-taken" &&
    afterEmailClash.passwordHash === "unusable" &&
    afterEmailClash.email === null &&
    (await findOpenAccountLink(prisma, chooserToken)) !== null,
);

const named = await redeemAccountLink(prisma, {
  token: chooserToken,
  passwordHash: "chosen-hash",
  signInName: HOLDER_USERNAME,
});
const chooserAfter = await prisma.user.findUniqueOrThrow({ where: { id: chooser.id } });
ok(
  "a username is set, and returned as the sign-in name",
  named.ok &&
    named.signInName === HOLDER_USERNAME &&
    chooserAfter.username === HOLDER_USERNAME &&
    chooserAfter.email === null &&
    chooserAfter.passwordHash === "chosen-hash",
);

const emailChooser = await phoneOnly("ZZ Verify Email Chooser", "+250788000002");
const emailChooserToken = tokenOf(
  (await issueAccountLink(prisma, { userId: emailChooser.id, purpose: AccountLinkPurpose.SETUP, issuedById: issuer.id })).url,
);
const emailed = await redeemAccountLink(prisma, {
  token: emailChooserToken,
  passwordHash: "chosen-hash",
  signInName: CHOSEN_EMAIL,
});
const emailChooserAfter = await prisma.user.findUniqueOrThrow({ where: { id: emailChooser.id } });
ok(
  "an email is set as the account's email, with no username, and returned as the sign-in name",
  emailed.ok &&
    emailed.signInName === CHOSEN_EMAIL &&
    emailChooserAfter.email === CHOSEN_EMAIL &&
    emailChooserAfter.username === null &&
    emailChooserAfter.mustChangePassword === false,
);

console.log("\nUsing");

const used = await redeemAccountLink(prisma, {
  token: secondToken,
  passwordHash: "chosen-hash",
  // Ignored: an account with an email chooses nothing.
  signInName: "zz_verify_ignored",
});
const account = await prisma.user.findUniqueOrThrow({ where: { id: holder.id } });
const usedRow = await prisma.accountLink.findUniqueOrThrow({
  where: { tokenHash: hashToken(secondToken) },
});

ok("the link sets the password", used.ok && account.passwordHash === "chosen-hash");
ok(
  "and returns the email as the sign-in name, setting no username",
  used.ok && used.signInName === HOLDER_EMAIL && account.username === null,
);
ok("and clears the temporary-password gate", account.mustChangePassword === false);
ok("it is marked used, its copy erased", usedRow.usedAt !== null && usedRow.tokenEncrypted === null);
ok(
  "it cannot be used twice",
  !(await redeemAccountLink(prisma, { token: secondToken, passwordHash: "again" })).ok &&
    (await prisma.user.findUniqueOrThrow({ where: { id: holder.id } })).passwordHash === "chosen-hash",
);

console.log("\nExpiry");

const longAgo = new Date(Date.now() - ACCOUNT_LINK_LIFETIME_MS - 60 * 60 * 1000);
const stale = await issue(AccountLinkPurpose.RESET, longAgo);
const staleToken = tokenOf(stale.url);
ok("an expired link does not open", (await findOpenAccountLink(prisma, staleToken)) === null);
ok(
  "nor sets a password",
  !(await redeemAccountLink(prisma, { token: staleToken, passwordHash: "late" })).ok,
);
ok("a new link replaces it", (await findOpenAccountLink(prisma, tokenOf((await issue()).url))) !== null);

console.log("\nA deactivated account");

const forInactive = await issue();
const inactiveToken = tokenOf(forInactive.url);
await prisma.user.update({ where: { id: holder.id }, data: { isActive: false } });
ok("its link does not open", (await findOpenAccountLink(prisma, inactiveToken)) === null);
ok(
  "nor sets a password",
  !(await redeemAccountLink(prisma, { token: inactiveToken, passwordHash: "inactive" })).ok,
);
ok(
  "and the attempt does not spend the link",
  (await prisma.accountLink.findUniqueOrThrow({ where: { tokenHash: hashToken(inactiveToken) } }))
    .usedAt === null,
);
await prisma.user.update({ where: { id: holder.id }, data: { isActive: true } });
ok(
  "once reactivated, the same link works",
  (await redeemAccountLink(prisma, { token: inactiveToken, passwordHash: "reactivated" })).ok,
);

console.log("\nAt the same moment");

const raced = tokenOf((await issue()).url);
const outcomes = await Promise.all([
  redeemAccountLink(prisma, { token: raced, passwordHash: "race-a" }),
  redeemAccountLink(prisma, { token: raced, passwordHash: "race-b" }),
]);
ok(
  "two submissions of one link: exactly one succeeds",
  outcomes.filter((outcome) => outcome.ok).length === 1,
);

await Promise.all([issue(), issue()]);
ok("two issues for one account: exactly one link is left open", (await openLinks(holder.id)) === 1);

console.log("\nA password reset");

await prisma.user.update({
  where: { id: holder.id },
  data: { passwordHash: "chosen-before-reset", mustChangePassword: false },
});
const reset = await issuePasswordResetLink(prisma, {
  userId: holder.id,
  issuedById: issuer.id,
  unusablePasswordHash: "unusable-after-reset",
});
const afterReset = await prisma.user.findUniqueOrThrow({ where: { id: holder.id } });
const resetRow = reset.ok
  ? await prisma.accountLink.findUnique({ where: { tokenHash: hashToken(tokenOf(reset.link.url)) } })
  : null;

ok(
  "the old password stops working at once",
  afterReset.passwordHash === "unusable-after-reset",
);
ok("the account goes back behind the gate", afterReset.mustChangePassword === true);
ok("a RESET link is issued", resetRow?.purpose === AccountLinkPurpose.RESET);
ok("it replaces the open link", (await openLinks(holder.id)) === 1);

await prisma.user.update({ where: { id: holder.id }, data: { isActive: false } });
const refusedReset = await issuePasswordResetLink(prisma, {
  userId: holder.id,
  issuedById: issuer.id,
  unusablePasswordHash: "should-not-land",
});
ok(
  "a deactivated account is not reset, and its password is untouched",
  !refusedReset.ok &&
    (await prisma.user.findUniqueOrThrow({ where: { id: holder.id } })).passwordHash ===
      "unusable-after-reset",
);
await prisma.user.update({ where: { id: holder.id }, data: { isActive: true } });

console.log("\nThe stored copy");

const viewable = await prisma.accountLink.findFirstOrThrow({
  where: { userId: holder.id, usedAt: null, revokedAt: null },
});
const [version, iv, tag, body] = viewable.tokenEncrypted!.split(".");
const flipped = `${body[0] === "A" ? "B" : "A"}${body.slice(1)}`;
ok("a tampered copy is refused", decryptToken([version, iv, tag, flipped].join(".")) === null);

const realKey = process.env.SETUP_LINK_KEY;
process.env.SETUP_LINK_KEY = Buffer.alloc(32, 7).toString("base64");
ok("a different key cannot read it", decryptToken(viewable.tokenEncrypted) === null);
delete process.env.SETUP_LINK_KEY;
ok("no key cannot read it", decryptToken(viewable.tokenEncrypted) === null);
const keyless = await issue();
ok(
  "without a key a link is still issued and works, with no copy",
  (await prisma.accountLink.findUniqueOrThrow({ where: { tokenHash: hashToken(tokenOf(keyless.url)) } }))
    .tokenEncrypted === null &&
    (await findOpenAccountLink(prisma, tokenOf(keyless.url))) !== null,
);
process.env.SETUP_LINK_KEY = realKey;

console.log("\nAn account made before usernames");

const oldStyle = await prisma.user.create({
  data: { email: OLD_STYLE_EMAIL, name: "ZZ Verify Old Style", passwordHash: "unusable" },
});
const oldReset = await issuePasswordResetLink(prisma, {
  userId: oldStyle.id,
  issuedById: issuer.id,
  unusablePasswordHash: "unusable-after-reset",
});
const oldToken = oldReset.ok ? tokenOf(oldReset.link.url) : "";
const oldOpen = await findOpenAccountLink(prisma, oldToken);
ok(
  "its reset link asks for no username, and shows its email",
  oldOpen?.choosesSignInName === false && oldOpen.signInName === OLD_STYLE_EMAIL,
);
const oldUsed = await redeemAccountLink(prisma, { token: oldToken, passwordHash: "old-style-new" });
const oldAfter = await prisma.user.findUniqueOrThrow({ where: { id: oldStyle.id } });
ok(
  "it sets the password and keeps signing in with the email",
  oldUsed.ok && oldUsed.signInName === OLD_STYLE_EMAIL && oldAfter.username === null,
);

console.log("\nThe database, without the code");

ok(
  "refuses a username with capitals",
  await rejects(() => prisma.user.update({ where: { id: oldStyle.id }, data: { username: "ZZ_Verify" } })),
);
ok(
  "refuses a username with an @",
  await rejects(() => prisma.user.update({ where: { id: oldStyle.id }, data: { username: "zz@verify" } })),
);
ok(
  "refuses a phone that is not +2507XXXXXXXX",
  await rejects(() => prisma.user.update({ where: { id: oldStyle.id }, data: { phone: "0788123456" } })),
);
ok(
  "refuses an account with neither email nor phone",
  await rejects(() => prisma.user.update({ where: { id: oldStyle.id }, data: { email: null } })),
);
await prisma.user.update({
  where: { id: oldStyle.id },
  data: { email: null, phone: "+250788000000" },
});
ok(
  "accepts an account with only a phone",
  (await prisma.user.findUniqueOrThrow({ where: { id: oldStyle.id } })).email === null,
);

const row = (overrides: Record<string, unknown>) => ({
  userId: issuer.id,
  purpose: AccountLinkPurpose.SETUP,
  tokenHash: hashToken(`${MARKER}-${Math.random()}`),
  expiresAt: new Date(Date.now() + 1000),
  issuedById: issuer.id,
  ...overrides,
});

ok(
  "refuses a hash that is not SHA-256 hex",
  await rejects(() => prisma.accountLink.create({ data: row({ tokenHash: "plain-link" }) })),
);
ok(
  "refuses an expiry before creation",
  await rejects(() =>
    prisma.accountLink.create({ data: row({ expiresAt: new Date(Date.now() - 1000) }) }),
  ),
);
ok(
  "refuses a used link that keeps its copy",
  await rejects(() =>
    prisma.accountLink.create({ data: row({ usedAt: new Date(), tokenEncrypted: "v1.x.y.z" }) }),
  ),
);
ok(
  "refuses a link both used and revoked",
  await rejects(() =>
    prisma.accountLink.create({ data: row({ usedAt: new Date(), revokedAt: new Date() }) }),
  ),
);
await prisma.accountLink.create({ data: row({}) });
ok(
  "refuses a second open link for one account",
  await rejects(() => prisma.accountLink.create({ data: row({}) })),
);

console.log("\nEmailing a link (a stub provider: nothing is sent)");

const outbox: { pendingAtSend: boolean; to: string; text: string }[] = [];
const stub = (answer: { ok: true; providerMessageId: string } | { ok: false; error: string }) => ({
  name: "stub",
  async send(request: { to: string; text: string; idempotencyKey: string }) {
    const row = await prisma.accountLinkEmail.findUnique({ where: { id: request.idempotencyKey } });
    outbox.push({ pendingAtSend: row?.status === "PENDING", to: request.to, text: request.text });
    return answer;
  },
});

const toEmail = await issue();
const sent = await emailAccountLink(prisma, stub({ ok: true, providerMessageId: "stub-1" }), {
  accountLinkId: toEmail.id,
  url: toEmail.url,
  requestedById: issuer.id,
});
const sentRow = await prisma.accountLinkEmail.findFirst({ where: { accountLinkId: toEmail.id } });
ok("an account with an email is emailed", sent.status === "sent" && sent.to === HOLDER_EMAIL);
ok("the outbox row is written before the send", outbox.at(-1)?.pendingAtSend === true);
ok(
  "and settled after: SENT, with the provider's id and who sent it",
  sentRow?.status === "SENT" &&
    sentRow.providerMessageId === "stub-1" &&
    sentRow.sentAt !== null &&
    sentRow.requestedById === issuer.id,
);
ok("the email carries the link", outbox.at(-1)?.text.includes(toEmail.url) === true);
ok(
  "but the row does not",
  !JSON.stringify(sentRow).includes(tokenOf(toEmail.url)),
);

const failed = await emailAccountLink(prisma, stub({ ok: false, error: "Resend refused it: test" }), {
  accountLinkId: toEmail.id,
  url: toEmail.url,
  requestedById: issuer.id,
});
const rows = await prisma.accountLinkEmail.findMany({
  where: { accountLinkId: toEmail.id },
  orderBy: { createdAt: "asc" },
});
ok(
  "a refused email is FAILED with the reason, and is a second row",
  failed.status === "failed" &&
    rows.length === 2 &&
    rows[1].status === "FAILED" &&
    rows[1].failureReason === "Resend refused it: test",
);
ok("the link still works after a failed email", (await findOpenAccountLink(prisma, tokenOf(toEmail.url))) !== null);

const phoneOnlyLink = await issueAccountLink(prisma, {
  userId: oldStyle.id,
  purpose: AccountLinkPurpose.SETUP,
  issuedById: issuer.id,
});
const noEmail = await emailAccountLink(prisma, stub({ ok: true, providerMessageId: "never" }), {
  accountLinkId: phoneOnlyLink.id,
  url: phoneOnlyLink.url,
  requestedById: issuer.id,
});
ok(
  "an account with only a phone gets no email and no row",
  noEmail.status === "no-email" &&
    (await prisma.accountLinkEmail.count({ where: { accountLinkId: phoneOnlyLink.id } })) === 0,
);

const emailRow = (overrides: Record<string, unknown>) => ({
  accountLinkId: toEmail.id,
  toEmail: HOLDER_EMAIL,
  subject: "s",
  requestedById: issuer.id,
  ...overrides,
});
ok(
  "the database refuses SENT without the provider's id",
  await rejects(() =>
    prisma.accountLinkEmail.create({ data: emailRow({ status: "SENT", sentAt: new Date() }) }),
  ),
);
ok(
  "and FAILED without a reason",
  await rejects(() => prisma.accountLinkEmail.create({ data: emailRow({ status: "FAILED" }) })),
);

console.log("\nAn account link by SMS, in the database");

const school = await prisma.school.findUniqueOrThrow({
  where: { slug: "kigali-heights-academy" },
  select: { id: true },
});
const smsStudent = await prisma.student.findFirstOrThrow({
  where: { schoolId: school.id },
  select: { id: true },
});
const smsLink = await issue();
const smsRow = (overrides: Record<string, unknown>) => ({
  schoolId: school.id,
  toPhone: "+250788000000",
  body: `${MARKER} Prime School Hub account setup: …/set-password/[link]`,
  creditsCharged: 1,
  provider: SmsProviderKind.LOG,
  requestedById: issuer.id,
  ...overrides,
});

const walletBefore = (await walletBalance(prisma, school.id)).balance;
const text = await prisma.smsMessage.create({
  data: smsRow({ accountLinkId: smsLink.id, status: "SENT", sentAt: new Date() }),
});
ok("an account-link SMS needs no student", text.studentId === null && text.studentSchoolId === null);
ok(
  "and is charged to the school's wallet like any SMS",
  (await walletBalance(prisma, school.id)).balance === walletBefore - 1,
);
ok(
  "a link with an SMS cannot be deleted from under its charge",
  await rejects(() => prisma.accountLink.delete({ where: { id: smsLink.id } })),
);
ok(
  "refuses an account-link SMS that also names a student",
  await rejects(() =>
    prisma.smsMessage.create({
      data: smsRow({ accountLinkId: smsLink.id, studentId: smsStudent.id, studentSchoolId: school.id }),
    }),
  ),
);
ok(
  "refuses a student's SMS without the student's school copy",
  await rejects(() =>
    prisma.$executeRaw`INSERT INTO "SmsMessage" ("id", "schoolId", "studentId", "accountLinkId", "toPhone", "body", "creditsCharged", "provider", "requestedById", "updatedAt")
      VALUES ('zz-verify-links-no-copy', ${school.id}, ${smsStudent.id}, NULL, '+250788000000', 'x', 0, 'LOG', ${issuer.id}, now())`,
  ),
);
ok(
  "refuses an SMS about nothing, with no student",
  await rejects(() => prisma.smsMessage.create({ data: smsRow({}) })),
);
await prisma.smsMessage.delete({ where: { id: text.id } });
ok("removing it gives the SMS back", (await walletBalance(prisma, school.id)).balance === walletBefore);

console.log("\nCleaning up");
await removeVerificationData();
ok(
  "verification data removed",
  (await prisma.user.count({
    where: { OR: [{ email: { startsWith: MARKER } }, { name: { startsWith: "ZZ Verify" } }] },
  })) === 0,
);

console.log(`\n${pass} passed, ${fail} failed`);
await prisma.$disconnect();
process.exit(fail === 0 ? 0 : 1);
