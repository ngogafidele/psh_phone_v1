// Relative imports, and the database client passed in, so that
// `prisma/verify-support.mts` runs these under plain node.
import type { Prisma, PrismaClient } from "./generated/prisma/client.ts";
import {
  SUPPORT_SEND_LIMIT,
  SUPPORT_SEND_WINDOW_MS,
  SUPPORT_THREAD_LIMIT,
  supportCutoff,
  type SupportMessageView,
  type SupportThread,
} from "./support.ts";

/**
 * The support chat's reads and writes. They decide nothing about who may call
 * them: the actions and routes resolve access first, and a school user's chat
 * is always found by their own id and the school the server returned.
 */

/** Messages that have not disappeared. Every read of SupportMessage must use it. */
export function liveMessagesWhere(now: Date = new Date()) {
  return { createdAt: { gt: supportCutoff(now) } } satisfies Prisma.SupportMessageWhereInput;
}

const MESSAGE_SELECT = {
  id: true,
  body: true,
  fromMonitor: true,
  createdAt: true,
  pagePath: true,
  images: { orderBy: { position: "asc" }, select: { id: true } },
  sender: { select: { name: true } },
} satisfies Prisma.SupportMessageSelect;

type MessageRow = Prisma.SupportMessageGetPayload<{ select: typeof MESSAGE_SELECT }>;

function toView(row: MessageRow, forMonitor: boolean): SupportMessageView {
  return {
    id: row.id,
    body: row.body,
    fromMonitor: row.fromMonitor,
    senderName: row.sender.name,
    createdAt: row.createdAt.toISOString(),
    pagePath: forMonitor ? row.pagePath : null,
    images: row.images.map((image) => image.id),
  };
}

export type ChatKey = { schoolId: string; userId: string } | { chatId: string };

function chatWhere(key: ChatKey): Prisma.SupportChatWhereUniqueInput {
  return "chatId" in key ? { id: key.chatId } : { schoolId_userId: key };
}

/** A chat as one side sees it, or null when there is none yet. */
export async function readThread(
  db: PrismaClient,
  key: ChatKey,
  forMonitor: boolean,
  now: Date = new Date(),
): Promise<SupportThread | null> {
  const chat = await db.supportChat.findUnique({
    where: chatWhere(key),
    select: {
      userReadUpTo: true,
      monitorsReadUpTo: true,
      messages: {
        where: liveMessagesWhere(now),
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: SUPPORT_THREAD_LIMIT,
        select: MESSAGE_SELECT,
      },
    },
  });

  if (!chat) return null;

  const own = forMonitor ? chat.monitorsReadUpTo : chat.userReadUpTo;
  const other = forMonitor ? chat.userReadUpTo : chat.monitorsReadUpTo;

  return {
    messages: chat.messages.reverse().map((row) => toView(row, forMonitor)),
    otherReadUpTo: other?.toISOString() ?? null,
    unread: chat.messages.filter(
      (row) => row.fromMonitor !== forMonitor && (!own || row.createdAt > own),
    ).length,
  };
}

/** How many replies a school user has not seen: the badge on the Support button. */
export async function countUnreadReplies(
  db: PrismaClient,
  key: { schoolId: string; userId: string },
  now: Date = new Date(),
): Promise<number> {
  const chat = await db.supportChat.findUnique({
    where: chatWhere(key),
    select: { id: true, userReadUpTo: true },
  });

  if (!chat) return 0;

  return db.supportMessage.count({
    where: {
      chatId: chat.id,
      fromMonitor: true,
      AND: [
        liveMessagesWhere(now),
        chat.userReadUpTo ? { createdAt: { gt: chat.userReadUpTo } } : {},
      ],
    },
  });
}

export type SendOutcome =
  | { ok: true; message: SupportMessageView }
  | { ok: false; reason: "not-found" | "too-many" };

/**
 * Asked before any image is uploaded, so a message already saved or over the
 * limit costs no upload. `sendSupportMessage` decides again under the lock.
 */
export async function checkBeforeSend(
  db: PrismaClient,
  key: ChatKey,
  input: { senderId: string; fromMonitor: boolean; clientKey: string },
): Promise<SendOutcome | null> {
  const chat = await db.supportChat.findUnique({ where: chatWhere(key), select: { id: true } });

  // A user's first message opens their chat.
  if (!chat) return "chatId" in key ? { ok: false, reason: "not-found" } : null;

  return refusalOrCopy(db, chat.id, input, new Date());
}

/** The copy already saved, or why it may not be sent; null when it may. */
async function refusalOrCopy(
  db: Pick<PrismaClient, "supportMessage">,
  chatId: string,
  input: { senderId: string; fromMonitor: boolean; clientKey: string },
  now: Date,
): Promise<SendOutcome | null> {
  const already = await db.supportMessage.findUnique({
    where: { chatId_clientKey: { chatId, clientKey: input.clientKey } },
    select: { ...MESSAGE_SELECT, senderId: true },
  });

  if (already) {
    return already.senderId === input.senderId
      ? { ok: true, message: toView(already, input.fromMonitor) }
      : { ok: false, reason: "not-found" };
  }

  if (input.fromMonitor) return null;

  const recent = await db.supportMessage.count({
    where: {
      chatId,
      fromMonitor: false,
      createdAt: { gt: new Date(now.getTime() - SUPPORT_SEND_WINDOW_MS) },
    },
  });

  return recent >= SUPPORT_SEND_LIMIT ? { ok: false, reason: "too-many" } : null;
}

/**
 * Saves one message, with the images already stored for it (`imageIds`). The
 * chat's row is locked first, so messages in a chat are written one after
 * another: their times run in order, the sending limit cannot be raced past,
 * and a message tried again after a lost answer finds the copy already saved
 * (`clientKey`) instead of writing a second.
 *
 * A user's first message opens their chat; a monitor only answers in one.
 */
export async function sendSupportMessage(
  db: PrismaClient,
  key: ChatKey,
  input: {
    senderId: string;
    fromMonitor: boolean;
    body: string;
    clientKey: string;
    pagePath: string | null;
    imageIds?: string[];
  },
): Promise<SendOutcome> {
  return db.$transaction(async (tx) => {
    if ("userId" in key) {
      await tx.supportChat.createMany({ data: [key], skipDuplicates: true });
    }

    const found = await tx.supportChat.findUnique({
      where: chatWhere(key),
      select: { id: true, schoolId: true },
    });

    if (!found) return { ok: false, reason: "not-found" } as const;

    await tx.$queryRaw`SELECT id FROM "SupportChat" WHERE id = ${found.id} FOR UPDATE`;

    const now = new Date();
    const settled = await refusalOrCopy(tx, found.id, input, now);

    if (settled) return settled;

    const imageIds = input.imageIds ?? [];
    const message = await tx.supportMessage.create({
      data: {
        schoolId: found.schoolId,
        chatId: found.id,
        senderId: input.senderId,
        fromMonitor: input.fromMonitor,
        body: input.body,
        clientKey: input.clientKey,
        pagePath: input.fromMonitor ? null : input.pagePath,
        imageCount: imageIds.length,
        createdAt: now,
      },
      select: MESSAGE_SELECT,
    });

    if (imageIds.length > 0) {
      const { count } = await tx.supportImage.updateMany({
        where: { id: { in: imageIds }, schoolId: found.schoolId, messageId: null },
        data: { messageId: message.id, messageSchoolId: found.schoolId },
      });

      // Never a message that claims images it does not have: nothing is saved.
      if (count !== imageIds.length) throw new Error("A support image went missing before its message was saved");
    }

    return {
      ok: true,
      message: { ...toView(message, input.fromMonitor), images: imageIds },
    } as const;
  });
}

/** Seen up to one message of the chat. Only ever moves forward. */
export async function markSupportRead(
  db: PrismaClient,
  key: ChatKey,
  messageId: string,
  asMonitor: boolean,
): Promise<void> {
  const message = await db.supportMessage.findFirst({
    where: {
      id: messageId,
      // A relation filter takes plain columns, not the compound key.
      chat: "chatId" in key ? { id: key.chatId } : { schoolId: key.schoolId, userId: key.userId },
    },
    select: { chatId: true, createdAt: true },
  });

  if (!message) return;

  const column = asMonitor ? "monitorsReadUpTo" : "userReadUpTo";

  await db.supportChat.updateMany({
    where: {
      id: message.chatId,
      OR: [{ [column]: null }, { [column]: { lt: message.createdAt } }],
    },
    data: { [column]: message.createdAt },
  });
}

/**
 * Takes a chat off the waiting list without a reply, up to the message the
 * monitor was looking at: one that arrived since keeps it waiting. False when
 * that message is not the chat's, has disappeared, or was already covered.
 */
export async function markSupportDone(
  db: PrismaClient,
  input: { chatId: string; messageId: string; monitorId: string },
  now: Date = new Date(),
): Promise<boolean> {
  const message = await db.supportMessage.findFirst({
    where: { id: input.messageId, chatId: input.chatId, ...liveMessagesWhere(now) },
    select: { createdAt: true },
  });

  if (!message) return false;

  const { count } = await db.supportChat.updateMany({
    where: {
      id: input.chatId,
      OR: [{ doneUpTo: null }, { doneUpTo: { lt: message.createdAt } }],
    },
    data: { doneUpTo: message.createdAt, doneById: input.monitorId },
  });

  return count === 1;
}

/** Deletes for good every message past its 7 days. Returns how many. */
export async function deleteExpiredMessages(
  db: PrismaClient,
  now: Date = new Date(),
): Promise<number> {
  const { count } = await db.supportMessage.deleteMany({
    where: { createdAt: { lte: supportCutoff(now) } },
  });

  return count;
}
