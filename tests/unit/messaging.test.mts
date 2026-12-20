import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  normaliseRwandanPhone,
  toDeliveryState,
} from "../../lib/messaging/provider.ts";
import { planRecipients } from "../../lib/messaging/recipients.ts";
import {
  SMS_MAX_LENGTH,
  composeBroadcast,
  contactFooter,
  composeEditedNotice,
  composeGuardianNotice,
  composePermissionNotice,
  gsm7Length,
  smsSegments,
  splitContactLine,
  toGsm7,
} from "../../lib/messaging/templates.ts";

describe("normaliseRwandanPhone", () => {
  const e164 = "+250788123456";

  test("accepts every way a Rwandan mobile number is written", () => {
    for (const raw of [
      "+250788123456",
      "250788123456",
      "0788123456",
      "788123456",
      "0788 123 456",
      "078-812-3456",
      "+250 (788) 123-456",
    ]) {
      assert.equal(normaliseRwandanPhone(raw), e164, raw);
    }
  });

  test("refuses what is not a Rwandan mobile", () => {
    for (const raw of [
      "",
      "12345",
      "0288123456", // landline prefix
      "+256788123456", // Uganda
      "07881234567", // one digit too many
    ]) {
      assert.equal(normaliseRwandanPhone(raw), null, raw);
    }
  });
});

describe("toDeliveryState", () => {
  test("maps the provider's words, whatever their case or spacing", () => {
    assert.equal(toDeliveryState("Delivered "), "delivered");
    assert.equal(toDeliveryState("PENDING"), "queued");
    assert.equal(toDeliveryState("queued"), "queued");
    assert.equal(toDeliveryState("sent"), "sent");
  });

  test("treats every refusal word as failed", () => {
    for (const word of ["failed", "undelivered", "rejected", "expired"]) {
      assert.equal(toDeliveryState(word), "failed", word);
    }
  });

  test("an unfamiliar word or a non-string is unknown, not guessed", () => {
    assert.equal(toDeliveryState("in transit"), "unknown");
    assert.equal(toDeliveryState(42), "unknown");
    assert.equal(toDeliveryState(null), "unknown");
  });
});

describe("GSM-7", () => {
  test("measures basic characters as one unit and extended as two", () => {
    assert.equal(gsm7Length(""), 0);
    assert.equal(gsm7Length("abc"), 3);
    assert.equal(gsm7Length("[]"), 4);
    assert.equal(gsm7Length("€"), 2);
  });

  test("is null when any character is outside the alphabet", () => {
    assert.equal(gsm7Length("ok ✓"), null);
  });

  test("folds pasted typography into its plain form", () => {
    assert.equal(toGsm7("“Hi” – it’s ok…"), '"Hi" - it\'s ok...');
    assert.equal(toGsm7("a b"), "a b");
  });

  test("keeps GSM-7 accents, strips others, and replaces the rest", () => {
    assert.equal(toGsm7("École"), "École");
    assert.equal(toGsm7("Mukêshimana"), "Mukeshimana");
    assert.equal(toGsm7("A✓B"), "A?B");
  });

  test("folded text is always GSM-7", () => {
    assert.notEqual(gsm7Length(toGsm7("Ünïcødé ✓ “quotes” — 😀")), null);
  });
});

describe("smsSegments", () => {
  test("160 units is one SMS, 161 is two parts of 153", () => {
    assert.equal(smsSegments(""), 0);
    assert.equal(smsSegments("a".repeat(160)), 1);
    assert.equal(smsSegments("a".repeat(161)), 2);
    assert.equal(smsSegments("a".repeat(306)), 2);
    assert.equal(smsSegments("a".repeat(307)), 3);
  });

  test("extended characters count double towards the limit", () => {
    assert.equal(smsSegments("a".repeat(158) + "€"), 1);
    assert.equal(smsSegments("a".repeat(159) + "€"), 2);
  });

  test("is null for text that is not GSM-7", () => {
    assert.equal(smsSegments("✓"), null);
  });
});

describe("composeGuardianNotice", () => {
  const notice = {
    schoolName: "Kigali Heights Academy",
    contactPhone: "+250788123456",
    studentName: "Aline Uwase",
    violationName: "Late arrival",
    pointsDeducted: 2,
    currentPoints: 38,
    occurredOn: "24 Sep 2026",
  };

  test("a short notice is sent in full", () => {
    assert.equal(
      composeGuardianNotice(notice),
      "Kigali Heights Academy: Umunyeshuri Aline Uwase yandikiwe ikosa: Late arrival, ku wa 24 Sep 2026. Amanota yagabanyijwe: 2; asigaje 38/40.\nTel: +250788123456",
    );
  });

  test("keeps the admin phone at the bottom when trimmed", () => {
    const text = composeGuardianNotice({ ...notice, schoolName: "S".repeat(90) });

    assert.equal(smsSegments(text), 1, text);
    assert.ok(text.startsWith("SSSS"), text);
    assert.ok(text.endsWith("\nTel: +250788123456"), text);
  });

  test("truncates to one SMS, ending in ASCII dots", () => {
    const text = composeGuardianNotice({
      ...notice,
      violationName: "Leaving the school compound without permission ".repeat(4),
    });

    assert.ok((gsm7Length(text) ?? Infinity) <= SMS_MAX_LENGTH, text);
    assert.ok(text.includes("...") && !text.includes("…"), text);
    assert.ok(text.endsWith("\nTel: +250788123456"), text);
  });

  test("is always a single GSM-7 SMS, whatever the names", () => {
    const text = composeGuardianNotice({
      ...notice,
      schoolName: "École Belle-Vue “Saint-Joseph” — Nyamirambo",
      studentName: "Hélène Mukêshimana Uwimana Ingabire",
    });

    assert.equal(smsSegments(text), 1, text);
  });

  test("a corrected notice says so before the student, in full", () => {
    assert.equal(
      composeGuardianNotice({ ...notice, corrected: true }),
      "Kigali Heights Academy: Ubutumwa bwakosowe. Umunyeshuri Aline Uwase yandikiwe ikosa: Late arrival, ku wa 24 Sep 2026. Amanota yagabanyijwe: 2; asigaje 38/40.\nTel: +250788123456",
    );
  });

  test("a corrected notice may take two SMS, and keeps its points", () => {
    // As long as ETAG TSS's real notices, which nearly filled one SMS already.
    const text = composeGuardianNotice({
      ...notice,
      schoolName: "ETAG TSS",
      studentName: "Ndayambaje Isaac Aime",
      violationName: "Gusakuza mwishuru no gutezamo akavuyo",
      corrected: true,
    });

    assert.equal(smsSegments(text), 2, text);
    assert.ok(text.endsWith("asigaje 38/40.\nTel: +250788123456"), text);
  });

  test("a corrected notice never runs to three SMS", () => {
    const text = composeGuardianNotice({
      ...notice,
      corrected: true,
      violationName: "Leaving the school compound without permission ".repeat(8),
    });

    assert.equal(smsSegments(text), 2, text);
    assert.ok(text.endsWith("\nTel: +250788123456"), text);
  });
});

describe("composeBroadcast", () => {
  test("trims and turns Windows line endings into single newlines", () => {
    assert.equal(composeBroadcast("  Hello\r\nparents\rof S6  "), "Hello\nparents\nof S6");
  });

  test("folds typography, but never cuts the school's own wording", () => {
    const long = "Meeting on Friday – please come. ".repeat(20);
    const composed = composeBroadcast(long);

    assert.ok(!composed.includes("–"));
    assert.equal(composed.length, long.trim().length);
  });

  test("ends with the sender's number on its own line", () => {
    assert.equal(composeBroadcast("  Meeting on Friday ", "0788123456"), "Meeting on Friday\nTel: 0788123456");
  });

  test("an empty message stays empty, with no number", () => {
    assert.equal(composeBroadcast("  \r\n ", "0788123456"), "");
  });

  test("with no number to give, nothing is added", () => {
    assert.equal(composeBroadcast("Hello", null), "Hello");
  });
});

describe("contactFooter", () => {
  test("is the number, folded like the rest of the message", () => {
    assert.equal(contactFooter("0788 123 456"), "Tel: 0788 123 456");
    assert.equal(contactFooter(null), null);
  });
});

describe("splitContactLine", () => {
  test("takes the Tel line off the end, leaving the words to edit", () => {
    assert.deepEqual(splitContactLine("KHA: Aline yahawe uruhushya.\nTel: 0788123456"), {
      words: "KHA: Aline yahawe uruhushya.",
      contactLine: "Tel: 0788123456",
    });
  });

  test("a text with no Tel line is all words", () => {
    assert.deepEqual(splitContactLine("KHA: Aline"), { words: "KHA: Aline", contactLine: null });
  });

  test("only a last line counts, not Tel: inside the words", () => {
    assert.deepEqual(splitContactLine("Call Tel: 0788 later\nThanks"), {
      words: "Call Tel: 0788 later\nThanks",
      contactLine: null,
    });
  });

  test("the standard notice splits back into its words and its line", () => {
    const notice = composeGuardianNotice({
      schoolName: "KHA",
      contactPhone: "0788123456",
      studentName: "Aline Uwase",
      violationName: "Late arrival",
      pointsDeducted: 2,
      currentPoints: 38,
      occurredOn: "24 Sep 2026",
    });
    const { words, contactLine } = splitContactLine(notice);

    assert.equal(contactLine, "Tel: 0788123456");
    assert.equal(`${words}\n${contactLine}`, notice);
  });
});

describe("composeEditedNotice", () => {
  test("an administrator's words get the sender's number as the last line", () => {
    assert.deepEqual(composeEditedNotice("  Muraho, mwaramutse – Aline ", "0788123456"), {
      ok: true,
      body: "Muraho, mwaramutse - Aline\nTel: 0788123456",
    });
  });

  test("a typed Tel line is kept as words; the server's own is still added", () => {
    const result = composeEditedNotice("Hello\nTel: 0700000000", "0788123456");

    assert.ok(result.ok && result.body.endsWith("Tel: 0700000000\nTel: 0788123456"));
  });

  test("an emptied text is refused", () => {
    assert.deepEqual(composeEditedNotice(" \n ", "0788123456"), {
      ok: false,
      error: "Write the text, or untick Text Parent 1.",
    });
  });

  test("up to 3 SMS, number included, and never cut", () => {
    // "\nTel: 0788123456" is 16 units: 443 + 16 = 459, the most three parts hold.
    const fits = composeEditedNotice("a".repeat(443), "0788123456");
    assert.ok(fits.ok && fits.body.length === 459);

    assert.deepEqual(composeEditedNotice("a".repeat(444), "0788123456"), {
      ok: false,
      error: "Keep the text to 3 SMS or fewer.",
    });
  });
});

describe("planRecipients", () => {
  const student = (id: string, parent1Phone: string | null) => ({ id, parent1Phone });

  const aline = student("aline", "0788 123 456");
  const eric = student("eric", "+250788123456"); // Aline's sibling, same phone
  const noPhone = student("no-phone", null);
  const blank = student("blank", "   ");
  const bad = student("bad", "12345");
  const jean = student("jean", "0788000111");

  const plan = planRecipients([aline, eric, noPhone, blank, bad, jean, aline]);

  test("texts a shared number once, owned by the first student listed", () => {
    assert.equal(plan.recipients.length, 2);
    assert.equal(plan.recipients[0]!.to, "+250788123456");
    assert.equal(plan.recipients[0]!.student, aline);
    assert.deepEqual(plan.recipients[0]!.alsoCovers, [eric]);
    assert.equal(plan.recipients[1]!.to, "+250788000111");
  });

  test("separates missing numbers from unusable ones", () => {
    assert.deepEqual(plan.noNumber, [noPhone, blank]);
    assert.deepEqual(plan.invalidNumber, [bad]);
  });

  test("a student selected twice is counted once", () => {
    const everyone = [
      ...plan.recipients.flatMap((r) => [r.student, ...r.alsoCovers]),
      ...plan.noNumber,
      ...plan.invalidNumber,
    ];

    assert.equal(everyone.filter((s) => s === aline).length, 1);
  });
});

describe("composePermissionNotice", () => {
  const notice = {
    schoolName: "Kigali Heights Academy",
    contactPhone: "+250788123456",
    studentName: "Aline Uwase",
    destination: "King Faisal Hospital",
    reason: "Dental appointment",
    departsAt: "5 Oct 14:30",
    returnsBy: "5 Oct 18:00",
  };

  test("a short notice is sent in full, reason last", () => {
    assert.equal(
      composePermissionNotice({ ...notice, schoolName: "KHA" }),
      "KHA: Aline Uwase yahawe uruhushya 5 Oct 14:30, agiye King Faisal Hospital. Agaruke 5 Oct 18:00. Kuko: Dental appointment\nTel: +250788123456",
    );
  });

  test("starts with the school name", () => {
    assert.equal(
      composePermissionNotice(notice),
      "Kigali Heights Academy: Aline Uwase yahawe uruhushya 5 Oct 14:30, agiye King Faisal Hospital. Agaruke 5 Oct 18:00. Kuko: Dental appointment\nTel: +250788123456",
    );
  });

  test("a long reason is cut, the where and when are kept, one SMS", () => {
    const text = composePermissionNotice({
      ...notice,
      reason: "Her grandmother is unwell and the family asked for her ".repeat(3),
    });

    assert.ok((gsm7Length(text) ?? Infinity) <= SMS_MAX_LENGTH, text);
    assert.equal(smsSegments(text), 1);
    assert.ok(text.includes("Agaruke 5 Oct 18:00. Kuko: Her"), text);
    assert.ok(text.endsWith("\nTel: +250788123456"), text);
  });

  test("typography in the form is folded into GSM-7", () => {
    const text = composePermissionNotice({
      ...notice,
      schoolName: "KHA",
      reason: "Father’s request",
    });

    assert.notEqual(gsm7Length(text), null, text);
    assert.ok(text.includes("Father's request"), text);
  });
});
