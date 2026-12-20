/**
 * Data-layer checks for the support chat (2026-12-14), running the real
 * functions of `lib/support-store.ts`: one chat per user and school, a message
 * tried again saved once, the sending limit, seen and done moving only
 * forward, images (with a stand-in for Cloudinary: see
 * `verify-support-images.mts` for the real one), the 7 days, and the
 * constraints.
 *
 * Its own schools and accounts, removed again on entry and exit.
 *
 *   node prisma/verify-support.mts
 */

import { PrismaPg } from "@prisma/adapter-pg";

import { TRANSACTION_OPTIONS } from "../lib/constants.ts";
import { PrismaClient } from "../lib/generated/prisma/client.ts";
import { SystemRole } from "../lib/generated/prisma/enums.ts";
import { chatStanding, SUPPORT_SEND_LIMIT } from "../lib/support.ts";
import type { EmailRequest } from "../lib/email/provider.ts";
import { MAX_TRIES, RETRY_AFTER_MS, sendSupportAlerts, type AlertFailures } from "../lib/support-alerts.ts";
import {
  discardImages,
  findImage,
  storeImages,
  sweepLooseImages,
  type CheckedImage,
  type ImageStorage,
} from "../lib/support-images.ts";
import {
  countUnreadReplies,
  deleteExpiredMessages,
  markSupportDone,
  markSupportRead,
  readThread,
  sendSupportMessage,
} from "../lib/support-store.ts";

// Keeps a DATABASE_URL already set, so it can be pointed at another database.
process.loadEnvFile(".env");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  transactionOptions: TRANSACTION_OPTIONS,
});

const MARK = "zz-verify-support";
const DAY_MS = 24 * 60 * 60 * 1000;

let pass = 0;
let fail = 0;

function ok(name: string, condition: boolean, detail = "") {
  console.log(`  ${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (condition) pass += 1;
  else fail += 1;
}

async function withRetry<T>(work: () => Promise<T>, tries = 4): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * attempt));
    }
  }
}

/** Refused by the named constraint (a CHECK's name is only in the message). */
async function refused(name: string, constraint: string, work: () => Promise<unknown>) {
  try {
    await work();
    ok(name, false, "was accepted");
  } catch (error) {
    const said = `${String(error)} ${JSON.stringify((error as { meta?: unknown }).meta ?? {})}`;
    ok(name, said.includes(constraint), said.includes(constraint) ? "" : said.slice(0, 300));
  }
}

async function cleanup() {
  // The chats go with their schools; the users' messages hold them (RESTRICT).
  await withRetry(() => prisma.school.deleteMany({ where: { slug: { startsWith: MARK } } }));
  await withRetry(() => prisma.user.deleteMany({ where: { email: { startsWith: MARK } } }));
}

const makeUser = (suffix: string, systemRole: SystemRole = SystemRole.USER) =>
  prisma.user.create({
    data: { email: `${MARK}-${suffix}@sms.invalid`, name: `Verify ${suffix}`, passwordHash: "x", systemRole },
  });

const makeSchool = (suffix: string) =>
  prisma.school.create({
    data: {
      name: `[verify-support ${suffix}]`,
      slug: `${MARK}-${suffix}`,
      type: "PRIMARY",
      residency: "DAY",
      location: "Test",
      studentNumberPrefix: "ZZS",
    },
  });

await cleanup();

try {
  const [a, b] = [await makeSchool("a"), await makeSchool("b")];
  const [teacher, colleague] = [await makeUser("teacher"), await makeUser("colleague")];
  const monitor = await makeUser("monitor", SystemRole.SYSTEM_MONITOR);

  const own = { schoolId: a.id, userId: teacher.id };
  const write = (body: string, clientKey: string, key = own) =>
    sendSupportMessage(prisma, key, {
      senderId: key.userId,
      fromMonitor: false,
      body,
      clientKey,
      pagePath: `/schools/${key.schoolId}/students`,
    });

  console.log("Writing");

  const [first, second] = await Promise.all([write("One", "key-00000001"), write("Two", "key-00000002")]);
  const chats = await prisma.supportChat.findMany({ where: { userId: teacher.id } });
  ok("two first messages at once open one chat", first.ok && second.ok && chats.length === 1, `${chats.length} chats`);
  const chatId = chats[0]!.id;

  const again = await write("One", "key-00000001");
  const stored = await prisma.supportMessage.count({ where: { chatId } });
  ok("a message tried again is saved once", again.ok && first.ok && again.message.id === first.message.id && stored === 2, `${stored} saved`);

  await write("Elsewhere", "key-00000001", { schoolId: b.id, userId: teacher.id });
  ok("the same user has a separate chat in another school", (await prisma.supportChat.count({ where: { userId: teacher.id } })) === 2);

  ok("a colleague in the school has no chat to read", (await readThread(prisma, { schoolId: a.id, userId: colleague.id }, false)) === null);

  const stranger = await sendSupportMessage(prisma, { chatId: "no-such-chat" }, {
    senderId: monitor.id, fromMonitor: true, body: "Hi", clientKey: "key-reply-000", pagePath: null,
  });
  ok("a monitor cannot open a chat by answering in none", !stranger.ok && stranger.reason === "not-found");

  console.log("Reading");

  const reply = await sendSupportMessage(prisma, { chatId }, {
    senderId: monitor.id, fromMonitor: true, body: "Try this", clientKey: "key-reply-001", pagePath: null,
  });
  if (!reply.ok || !first.ok) throw new Error("setup failed");

  const mine = (await readThread(prisma, own, false))!;
  const theirs = (await readThread(prisma, { chatId }, true))!;
  ok("both sides read the same messages in order", mine.messages.map((m) => m.id).join() === theirs.messages.map((m) => m.id).join() && mine.messages.at(-1)!.id === reply.message.id);
  ok("only the monitor is given the page", mine.messages.every((m) => m.pagePath === null) && theirs.messages.some((m) => m.pagePath !== null));
  ok("each side's unseen are the other's messages", mine.unread === 1 && theirs.unread === 2, `${mine.unread}, ${theirs.unread}`);
  ok("the badge counts the same", (await countUnreadReplies(prisma, own)) === 1);

  await markSupportRead(prisma, own, reply.message.id, false);
  ok("seen clears the badge", (await countUnreadReplies(prisma, own)) === 0);
  await markSupportRead(prisma, own, first.message.id, false);
  ok("seen never moves back", (await countUnreadReplies(prisma, own)) === 0);

  await markSupportRead(prisma, { schoolId: b.id, userId: teacher.id }, reply.message.id, false);
  const other = await prisma.supportChat.findUniqueOrThrow({ where: { schoolId_userId: { schoolId: b.id, userId: teacher.id } } });
  ok("another chat's message marks nothing", other.userReadUpTo === null);

  console.log("Waiting and done");

  const standing = async () => {
    const chat = await prisma.supportChat.findUniqueOrThrow({ where: { id: chatId }, include: { messages: true } });
    return chatStanding(chat.messages, chat).waitingSince;
  };
  ok("a reply ends the wait", (await standing()) === null);

  const third = await write("Thanks", "key-00000003");
  if (!third.ok) throw new Error("setup failed");
  ok("a new message waits again", (await standing()) !== null);

  const finish = (messageId: string) => markSupportDone(prisma, { chatId, messageId, monitorId: monitor.id });
  await finish(first.message.id);
  ok("done up to an older message leaves the newer one waiting", (await standing()) !== null);
  ok("done up to the latest ends the wait", (await finish(third.message.id)) && (await standing()) === null);
  ok("done twice changes nothing", !(await finish(third.message.id)));

  console.log("Images");

  // What Cloudinary would hold, and a switch to make it fail.
  const files = new Set<string>();
  let refuseUpload = "";
  let refuseDelete = false;
  const storage: ImageStorage = {
    async upload(publicId, bytes) {
      if (refuseUpload && bytes[0] === Number(refuseUpload)) return { ok: false, error: "Refused" };
      files.add(publicId);
      return { ok: true };
    },
    async remove(publicId) {
      if (refuseDelete) return false;
      files.delete(publicId);
      return true;
    },
  };
  const image = (first: number): CheckedImage => ({ bytes: new Uint8Array([first]), type: "jpeg" });
  const store = (...images: CheckedImage[]) => storeImages(prisma, storage, a, images);
  const loose = () => prisma.supportImage.count({ where: { schoolId: a.id, messageId: null } });
  const sendImages = (clientKey: string, imageIds: string[], body = "") =>
    sendSupportMessage(prisma, own, { senderId: teacher.id, fromMonitor: false, body, clientKey, pagePath: null, imageIds });

  const three = await store(image(1), image(2), image(3));
  if (!three.ok) throw new Error("setup failed");
  const pictured = await sendImages("key-image-001", three.ids);
  ok("a message may be only images, kept in order", pictured.ok && pictured.message.images.join() === three.ids.join());
  const read = (await readThread(prisma, own, false))!.messages.at(-1)!;
  ok("and reads back the same", read.images.join() === three.ids.join());

  const spare = await store(image(4));
  if (!spare.ok || !pictured.ok) throw new Error("setup failed");
  const repeated = await sendImages("key-image-001", spare.ids);
  ok("tried again, it keeps its first images", repeated.ok && repeated.message.images.join() === three.ids.join());
  await discardImages(prisma, storage, [...spare.ids, ...three.ids]);
  ok("taking back the spare copy leaves the message's own", files.size === 3 && (await loose()) === 0, `${files.size} files`);

  refuseUpload = "9";
  const half = await store(image(5), image(9));
  refuseUpload = "";
  ok("one failed upload takes back the rest", !half.ok && files.size === 3 && (await loose()) === 0, `${files.size} files`);

  await sendImages("key-image-002", three.ids).then(
    () => ok("another message cannot take them", false),
    () => ok("another message cannot take them", true),
  );
  ok("and that message is not saved", (await prisma.supportMessage.count({ where: { chatId, clientKey: "key-image-002" } })) === 0);

  const seen = (userId: string, schoolId = a.id) => findImage(prisma, three.ids[0]!, { schoolId, userId });
  ok("its user finds an image", (await seen(teacher.id)) !== null);
  ok("a monitor finds it", (await findImage(prisma, three.ids[0]!, null)) !== null);
  ok("a colleague does not", (await seen(colleague.id)) === null);
  ok("nor its user from another school", (await seen(teacher.id, b.id)) === null);

  const abandoned = await store(image(6));
  if (!abandoned.ok) throw new Error("setup failed");
  ok("an image with no message is shown to nobody", (await findImage(prisma, abandoned.ids[0]!, null)) === null);
  // Beside real images on a shared database: only its own are ever "deleted".
  const only = { ...storage, remove: async (id: string) => (id.includes(MARK) ? storage.remove(id) : false) };
  await sweepLooseImages(prisma, only);
  ok("the cleanup leaves a send under way alone", files.size === 4);

  const picturedRow = { where: { id: pictured.message.id } };
  await prisma.supportMessage.update({ ...picturedRow, data: { createdAt: new Date(Date.now() - 7 * DAY_MS - 1000) } });
  ok("past 7 days an image is gone before any cleanup", (await seen(teacher.id)) === null && (await findImage(prisma, three.ids[0]!, null)) === null);

  await deleteExpiredMessages(prisma);
  ok("the message's end leaves its images to delete", (await prisma.supportMessage.count(picturedRow)) === 0 && (await loose()) === 4);

  const later = new Date(Date.now() + 2 * 60 * 60_000);
  refuseDelete = true;
  await sweepLooseImages(prisma, only, later);
  ok("a file that would not delete is remembered", (await loose()) === 4);
  refuseDelete = false;
  await sweepLooseImages(prisma, only, later);
  ok("and deleted next time", files.size === 0 && (await loose()) === 0, `${files.size} files`);

  console.log("Emails");

  const c = await makeSchool("c");
  const [asker, phoneOnly] = [
    await makeUser("asker"),
    await prisma.user.create({ data: { email: `${MARK}-phone@sms.invalid`, phone: "+250788000001", name: "Verify phone", passwordHash: "x" } }),
  ];
  await prisma.schoolMembership.createMany({
    data: [asker, phoneOnly].map((user) => ({ userId: user.id, schoolId: c.id, role: "STAFF" as const })),
  });

  const MINUTE = 60_000;
  const start = Date.now();
  const at = (minute: number) => new Date(start + minute * MINUTE);
  const failures: AlertFailures = new Map();
  let outbox: EmailRequest[] = [];
  let refuse = false;
  const provider = {
    name: "stub",
    async send(request: EmailRequest) {
      outbox.push(request);
      return refuse ? { ok: false as const, error: "stub refused" } : { ok: true as const, providerMessageId: "stub" };
    },
  };
  /** What one round sends to this script's own accounts, at that minute. */
  const round = async (minute: number, base = "https://example.invalid") => {
    outbox = [];
    const quiet = console.error;
    if (refuse) console.error = () => {};
    await sendSupportAlerts(prisma, provider, base, { failures, now: at(minute), pauseMs: 0, schoolId: c.id, monitorsTo: monitor.email! });
    console.error = quiet;
    return outbox.map((email) => email.to.slice(MARK.length + 1, email.to.indexOf("@"))).sort().join();
  };
  const post = async (userId: string, minute: number, fromMonitor = false) => {
    const chat = await prisma.supportChat.findUnique({ where: { schoolId_userId: { schoolId: c.id, userId } } });
    const result = await sendSupportMessage(prisma, fromMonitor ? { chatId: chat!.id } : { schoolId: c.id, userId }, {
      senderId: fromMonitor ? monitor.id : userId, fromMonitor, body: "A secret about a student", clientKey: `key-mail-${minute}-${userId.slice(-6)}`, pagePath: null,
    });
    if (!result.ok) throw new Error("setup failed");
    await prisma.supportMessage.update({ where: { id: result.message.id }, data: { createdAt: at(minute) } });
    return result.message.id;
  };

  await post(asker.id, 0);
  ok("nobody is emailed in the first 5 minutes", (await round(4)) === "");
  ok("then the monitors' address is", (await round(5)) === "monitor");
  ok("with who and where, never what was written", outbox[0]!.text.includes("Verify asker") && outbox[0]!.text.includes(c.name) && !outbox[0]!.text.includes("secret"));
  await post(asker.id, 6);
  ok("more messages in the same wait send nothing", (await round(20)) === "");

  const replyId = await post(asker.id, 21, true);
  ok("a reply is given 5 minutes to be seen", (await round(25)) === "");
  ok("then its user is emailed", (await round(26)) === "asker" && !outbox[0]!.text.includes("secret"));
  await post(asker.id, 27, true);
  ok("a second unseen reply sends nothing", (await round(40)) === "");
  await markSupportRead(prisma, { schoolId: c.id, userId: asker.id }, replyId, false);

  await post(asker.id, 41);
  const seenReply = await post(asker.id, 42, true);
  await markSupportRead(prisma, { schoolId: c.id, userId: asker.id }, seenReply, false);
  ok("an answer in time, and seen, sends nothing to anyone", (await round(60)) === "");

  await Promise.all([post(asker.id, 61), post(phoneOnly.id, 62)]);
  ok("two waiting make one email", (await round(70)) === "monitor" && outbox[0]!.subject.includes("2 people"));

  await prisma.user.update({ where: { id: phoneOnly.id }, data: { email: null } });
  await post(phoneOnly.id, 71, true);
  ok("a user with no email is left out", (await round(80)) === "");
  await prisma.user.update({ where: { id: phoneOnly.id }, data: { email: `${MARK}-phone@sms.invalid` } });
  await prisma.schoolMembership.updateMany({ where: { userId: phoneOnly.id }, data: { isActive: false } });
  ok("so is one who has left the school", (await round(80)) === "");

  await post(asker.id, 81, true);
  await post(asker.id, 90);
  refuse = true;
  ok("both sides can be due in one round", (await round(100)) === "asker,monitor");
  ok("after a failure it waits before trying again", (await round(101)) === "");
  refuse = false;
  ok("then sends what failed", (await round(100 + RETRY_AFTER_MS / MINUTE)) === "asker,monitor");
  ok("once", (await round(130)) === "");

  await post(asker.id, 131, true);
  await post(asker.id, 140);
  refuse = true;
  let tries = 0;
  for (let i = 0; i < MAX_TRIES + 3; i += 1) if ((await round(150 + i * 11)).includes("monitor")) tries += 1;
  ok("a send that keeps failing is given up", tries === MAX_TRIES, `${tries} tries`);
  refuse = false;

  await post(asker.id, 300, true);
  await post(asker.id, 301);
  const rounds = await Promise.all([1, 2].map(() => sendSupportAlerts(prisma, provider, "https://example.invalid", { now: at(310), pauseMs: 0, schoolId: c.id, monitorsTo: monitor.email! })));
  const repeats = new Set(outbox.map((email) => email.idempotencyKey));
  ok("two rounds at once send each email once", repeats.size === outbox.length && rounds.some((r) => r.sent > 0), `${outbox.length} emails`);

  console.log("Limits and the 7 days");

  for (let i = 0; i < SUPPORT_SEND_LIMIT; i += 1) await write(`Many ${i}`, `key-many-${100 + i}`);
  const over = await write("One too many", "key-overflow-1");
  ok(`no more than ${SUPPORT_SEND_LIMIT} in ten minutes`, !over.ok && over.reason === "too-many");

  await prisma.supportMessage.update({ where: { id: first.message.id }, data: { createdAt: new Date(Date.now() - 7 * DAY_MS - 1000) } });
  if (second.ok) {
    await prisma.supportMessage.update({ where: { id: second.message.id }, data: { createdAt: new Date(Date.now() - 7 * DAY_MS + 60_000) } });
  }
  const left = (await readThread(prisma, own, false))!.messages.map((m) => m.id);
  ok("a message past 7 days is gone before any cleanup", !left.includes(first.message.id));
  ok("one just inside them is still there", second.ok && left.includes(second.message.id));

  await deleteExpiredMessages(prisma);
  ok("the cleanup deletes it for good", (await prisma.supportMessage.count({ where: { id: first.message.id } })) === 0);
  ok("and only it", second.ok && (await prisma.supportMessage.count({ where: { id: second.message.id } })) === 1);

  console.log("Constraints");

  const row = { schoolId: a.id, chatId, senderId: teacher.id, fromMonitor: false, body: "x", clientKey: "key-check-001" };
  const create = (data: Partial<typeof row & { pagePath: string; imageCount: number }>) => () => prisma.supportMessage.create({ data: { ...row, ...data } });
  await refused("a chat's message cannot belong to another school", "SupportMessage_chatId_schoolId_fkey", create({ schoolId: b.id }));
  await refused("a blank message", "SupportMessage_body_check", create({ body: "  " }));
  await refused("a message over 2000 characters", "SupportMessage_body_check", create({ body: "a".repeat(2001) }));
  await refused("more than three images", "SupportMessage_imageCount_check", create({ imageCount: 4 }));
  const held = await prisma.supportMessage.findFirstOrThrow({ where: { chatId } });
  const hold = (data: object) => () =>
    prisma.supportImage.create({ data: { schoolId: a.id, position: 0, publicId: `${MARK}-x`, messageId: held.id, messageSchoolId: a.id, ...data } });
  await refused("an image in another school's message", "SupportImage_message_check", hold({ schoolId: b.id }));
  await refused("an image said to be another school's", "SupportImage_messageId_messageSchoolId_fkey", hold({ schoolId: b.id, messageSchoolId: b.id }));
  await refused("half of an image's message", "SupportImage_message_check", hold({ messageSchoolId: null }));
  await refused("a fourth place", "SupportImage_position_check", hold({ position: 3 }));
  await refused("a page outside the schools", "SupportMessage_pagePath_check", create({ pagePath: "https://example.com" }));
  await refused("a page on a reply", "SupportMessage_pagePath_check", create({ fromMonitor: true, pagePath: "/schools/x" }));
  await refused("the same key twice", "SupportMessage_chatId_clientKey_key", create({ clientKey: "key-00000003" }));
  await refused("a second chat in the school", "SupportChat_schoolId_userId_key", () => prisma.supportChat.create({ data: own }));
  await refused("done by nobody", "SupportChat_done_check", () => prisma.supportChat.update({ where: { id: chatId }, data: { doneById: null } }));
  // One who only answered, as `monitor` is also held by the chat they marked done.
  const answerer = await makeUser("answerer", SystemRole.SYSTEM_MONITOR);
  await create({ senderId: answerer.id, fromMonitor: true, clientKey: "key-check-002" })();
  await refused("deleting someone who answered", "SupportMessage_senderId_fkey", () => prisma.user.delete({ where: { id: answerer.id } }));

  await prisma.school.delete({ where: { id: a.id } });
  ok("a school's chats go with it", (await prisma.supportMessage.count({ where: { schoolId: a.id } })) === 0);
} finally {
  await cleanup().catch((error) => {
    console.error(`CLEANUP FAILED — ${MARK}-* rows may remain`, error);
    fail += 1;
  });
  await prisma.$disconnect();
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail === 0 ? 0 : 1;
