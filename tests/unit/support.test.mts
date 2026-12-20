import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { supportMessageSchema } from "../../lib/schemas/support.ts";
import { createWakeQueue, supportAlertsEnabled, type WakeClock } from "../../lib/support-alerts.ts";
import { supportCleanupEnabled } from "../../lib/support-cleanup.ts";
import { checkSupportImages } from "../../lib/support-images.ts";
import {
  byInboxOrder,
  chatStanding,
  cleanPagePath,
  emailDue,
  isLate,
  messagePreview,
  SUPPORT_IMAGE_MAX_BYTES,
  SUPPORT_MAX_IMAGES,
  supportCutoff,
  unseenReplySince,
} from "../../lib/support.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 14, 8, minute));
const user = (minute: number) => ({ fromMonitor: false, createdAt: at(minute) });
const reply = (minute: number) => ({ fromMonitor: true, createdAt: at(minute) });
const fresh = { doneUpTo: null, monitorsReadUpTo: null };

describe("chatStanding", () => {
  test("waits from the first unanswered message, not the latest", () => {
    assert.deepEqual(chatStanding([user(1), user(5)], fresh), { waitingSince: at(1), unread: 2 });
  });

  test("a reply answers everything before it", () => {
    assert.equal(chatStanding([user(1), reply(2)], fresh).waitingSince, null);
  });

  test("a message after the reply waits again, whatever order they come in", () => {
    assert.deepEqual(chatStanding([user(1), reply(2), user(3)], fresh).waitingSince, at(3));
    assert.deepEqual(chatStanding([user(3), reply(2), user(1)], fresh).waitingSince, at(3));
  });

  test("done covers up to its message only", () => {
    const done = { doneUpTo: at(1), monitorsReadUpTo: null };
    assert.equal(chatStanding([user(1)], done).waitingSince, null);
    assert.deepEqual(chatStanding([user(1), user(2)], done).waitingSince, at(2));
  });

  test("read messages still wait, but are not new", () => {
    const read = { doneUpTo: null, monitorsReadUpTo: at(1) };
    assert.deepEqual(chatStanding([user(1), user(2)], read), { waitingSince: at(1), unread: 1 });
  });
});

test("the inbox: longest wait first, then the latest message", () => {
  const rows = [
    { name: "answered earlier", waitingSince: null, latestAt: at(1) },
    { name: "waiting since 4", waitingSince: at(4), latestAt: at(9) },
    { name: "answered later", waitingSince: null, latestAt: at(8) },
    { name: "waiting since 2", waitingSince: at(2), latestAt: at(2) },
  ];

  assert.deepEqual(
    rows.sort(byInboxOrder).map((row) => row.name),
    ["waiting since 2", "waiting since 4", "answered later", "answered earlier"],
  );
});

test("messages last 7 days, and a chat waiting 5 is late", () => {
  const now = new Date("2026-12-14T08:00:00Z");
  assert.equal(supportCutoff(now).toISOString(), "2026-12-07T08:00:00.000Z");
  assert.equal(isLate(new Date("2026-12-09T08:00:00Z"), now), true);
  assert.equal(isLate(new Date("2026-12-09T08:00:01Z"), now), false);
});

test("a message keeps the page it was sent from only inside its own school", () => {
  assert.equal(cleanPagePath("s1", "/schools/s1"), "/schools/s1");
  assert.equal(cleanPagePath("s1", "/schools/s1/students/list"), "/schools/s1/students/list");

  for (const path of [
    "/schools/s2/students",
    "/schools/s10",
    "/system",
    "https://example.com/schools/s1",
    "//example.com",
    "/schools/s1//example.com",
    "/schools/s1/../s2",
    "/schools/s1/students?q=Jean",
    `/schools/s1/${"a".repeat(300)}`,
    null,
    {},
  ]) {
    assert.equal(cleanPagePath("s1", path), null, String(path));
  }
});

test("a message needs words or an image, at most 2000 characters, and a key", () => {
  const ok = (body: string, clientKey = "abc12345-def", imageCount = 0) =>
    supportMessageSchema.safeParse({ body, clientKey, imageCount }).success;

  assert.equal(ok("Hello"), true);
  assert.equal(ok("  \n "), false);
  assert.equal(ok("", undefined, 1), true);
  assert.equal(ok("a".repeat(2000)), true);
  assert.equal(ok("a".repeat(2001)), false);
  assert.equal(ok("Hello", "short"), false);
  assert.equal(ok("Hello", "NOT A KEY!!"), false);
});

describe("checkSupportImages", () => {
  const jpeg = (size = 100) => {
    const bytes = new Uint8Array(size);
    bytes.set([0xff, 0xd8, 0xff, 0xe0]);
    return bytes;
  };

  test("takes up to three images", () => {
    assert.equal(checkSupportImages([]).ok, true);
    assert.equal(checkSupportImages([jpeg(), jpeg(), jpeg()]).ok, true);
    assert.equal(checkSupportImages([jpeg(), jpeg(), jpeg(), jpeg()]).ok, false);
  });

  test("goes by the bytes, so a page or an SVG is refused", () => {
    assert.equal(checkSupportImages([new TextEncoder().encode("<svg onload=alert(1)>")]).ok, false);
    assert.equal(checkSupportImages([jpeg(), new Uint8Array()]).ok, false);
  });

  test("the size limit leaves a full message under the 3 MB an action takes", () => {
    assert.equal(checkSupportImages([jpeg(SUPPORT_IMAGE_MAX_BYTES)]).ok, true);
    assert.equal(checkSupportImages([jpeg(SUPPORT_IMAGE_MAX_BYTES + 1)]).ok, false);
    assert.ok(SUPPORT_MAX_IMAGES * SUPPORT_IMAGE_MAX_BYTES + 50 * 1024 < 3 * 1024 * 1024);
  });
});

test("the inbox says how many images a message without words has", () => {
  assert.equal(messagePreview("Hello", 2), "Hello");
  assert.equal(messagePreview("", 1), "1 image");
  assert.equal(messagePreview("", 3), "3 images");
});

describe("emails about a wait", () => {
  test("after 5 minutes, and once however many messages follow", () => {
    assert.equal(emailDue(at(0), null, at(4)), false);
    assert.equal(emailDue(at(0), null, at(5)), true);
    assert.equal(emailDue(at(0), at(0), at(60)), false);
    assert.equal(emailDue(at(0), at(3), at(60)), false);
    assert.equal(emailDue(at(10), at(3), at(15)), true);
    assert.equal(emailDue(null, null, at(60)), false);
  });

  test("a reply is unseen from the first one after what the user last saw", () => {
    assert.deepEqual(unseenReplySince([reply(5), user(3), reply(2)], null), at(2));
    assert.deepEqual(unseenReplySince([reply(5), reply(2)], at(2)), at(5));
    assert.equal(unseenReplySince([reply(5)], at(5)), null);
    assert.equal(unseenReplySince([user(5)], null), null);
  });

  test("only from a production server with email and an https address", () => {
    const env = {
      NODE_ENV: "production",
      RESEND_API_KEY: "k",
      EMAIL_FROM: "a@b.c",
      NEXTAUTH_URL: "https://primeschoolhub.com",
    };
    assert.equal(supportAlertsEnabled(env), true);
    assert.equal(supportAlertsEnabled({ ...env, NEXTAUTH_URL: "http://localhost:3000" }), false);
    assert.equal(supportAlertsEnabled({ ...env, RESEND_API_KEY: "" }), false);
    assert.equal(supportAlertsEnabled({ ...env, SUPPORT_EMAILS: "off" }), false);
    assert.equal(supportAlertsEnabled({ ...env, NODE_ENV: "development" }), false);
  });
});

describe("the email rounds' timer (no checks while nobody writes)", () => {
  function fakeClock() {
    let now = 0;
    let timers: { at: number; run: () => void; id: number }[] = [];
    let ids = 0;
    const clock: WakeClock = {
      now: () => now,
      setTimer: (run, ms) => {
        const id = ++ids;
        timers.push({ at: now + ms, run, id });
        return id;
      },
      clearTimer: (id) => {
        timers = timers.filter((timer) => timer.id !== id);
      },
    };
    return {
      clock,
      armed: () => timers.length,
      /** Moves time on, firing timers that fall due, and lets their rounds finish. */
      async advance(ms: number) {
        const end = now + ms;
        for (;;) {
          const next = timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
          if (!next) break;
          timers = timers.filter((timer) => timer !== next);
          now = next.at;
          next.run();
          await new Promise((done) => setImmediate(done));
        }
        now = end;
      },
    };
  }

  test("nothing added, nothing runs: no timer at all", async () => {
    const time = fakeClock();
    let rounds = 0;
    createWakeQueue(async () => (rounds++, []), time.clock);
    await time.advance(24 * 60 * 60_000);
    assert.equal(rounds, 0);
    assert.equal(time.armed(), 0);
  });

  test("runs once at the time added, then sleeps", async () => {
    const time = fakeClock();
    const at: number[] = [];
    const queue = createWakeQueue(async () => (at.push(time.clock.now()), []), time.clock);
    queue.add(310_000);
    await time.advance(60 * 60_000);
    assert.deepEqual(at, [310_000]);
    assert.equal(time.armed(), 0);
  });

  test("times close together are one round; one further away is another", async () => {
    const time = fakeClock();
    const at: number[] = [];
    const queue = createWakeQueue(async () => (at.push(time.clock.now()), []), time.clock);
    queue.add(300_000);
    queue.add(320_000);
    queue.add(100_000);
    queue.add(900_000);
    await time.advance(60 * 60_000);
    assert.deepEqual(at, [100_000, 300_000, 900_000]);
    assert.deepEqual(queue.pending(), []);
  });

  test("a retry a round asks for is run later, and only then", async () => {
    const time = fakeClock();
    const at: number[] = [];
    const queue = createWakeQueue(async () => {
      at.push(time.clock.now());
      return at.length === 1 ? [time.clock.now() + 600_000] : [];
    }, time.clock);
    queue.add(0);
    await time.advance(60 * 60_000);
    assert.deepEqual(at, [0, 600_000]);
  });

  test("a failing round is logged and the next time still runs", async () => {
    const time = fakeClock();
    const at: number[] = [];
    const logged = console.error;
    console.error = () => {};
    try {
      const queue = createWakeQueue(async () => {
        at.push(time.clock.now());
        if (at.length === 1) throw new Error("down");
        return [];
      }, time.clock);
      queue.add(1_000);
      queue.add(500_000);
      await time.advance(60 * 60_000);
    } finally {
      console.error = logged;
    }
    assert.deepEqual(at, [1_000, 500_000]);
  });
});

test("the cleanup runs on a production server only, never in a build", () => {
  const building = { NODE_ENV: "production", NEXT_PHASE: "phase-production-build" };
  assert.equal(supportCleanupEnabled({ NODE_ENV: "production" }), true);
  assert.equal(supportCleanupEnabled({ NODE_ENV: "development" }), false);
  assert.equal(supportCleanupEnabled(building), false);
});
