import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  addDays,
  describeChange,
  formatInvoiceNumber,
  invoiceStatus,
  invoiceTotal,
  sameInvoice,
  termLabel,
  type InvoiceSnapshot,
} from "../../lib/invoices.ts";
import { invoiceFieldErrors, invoiceSchema, markPaidSchema } from "../../lib/schemas/invoices.ts";

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const snapshot = (overrides: Partial<InvoiceSnapshot> = {}): InvoiceSnapshot => ({
  school: { id: "s1", name: "Kigali Heights Academy" },
  term: { id: "t1", label: "Term 1, 2026-2027" },
  issuedOn: "2026-12-02",
  dueOn: "2027-01-01",
  notes: null,
  lines: [{ description: "Subscription, Term 1", quantity: 1, unitPrice: 300_000 }],
  total: 300_000,
  paidOn: null,
  ...overrides,
});

const form = (overrides: Record<string, string> = {}) => ({
  schoolId: "s1",
  termId: "",
  issuedOn: "2026-12-02",
  dueOn: "2027-01-01",
  notes: "",
  lines: JSON.stringify([{ description: "Subscription, Term 1", quantity: "1", unitPrice: "300,000" }]),
  ...overrides,
});

describe("invoice numbers and totals", () => {
  test("numbers are the year and a four-digit place", () => {
    assert.equal(formatInvoiceNumber(2026, 1), "INV-2026-0001");
    assert.equal(formatInvoiceNumber(2027, 123), "INV-2027-0123");
  });

  test("the total is quantity times price, summed", () => {
    assert.equal(
      invoiceTotal([
        { quantity: 1, unitPrice: 300_000 },
        { quantity: 250, unitPrice: 15 },
        { quantity: 3, unitPrice: 0 },
      ]),
      303_750,
    );
    assert.equal(invoiceTotal([]), 0);
  });

  test("due thirty days on, across a month and a year", () => {
    assert.equal(addDays("2026-12-02", 30), "2027-01-01");
    assert.equal(addDays("2027-02-15", 30), "2027-03-17");
  });

  test("a term is named with its year", () => {
    assert.equal(termLabel({ name: "Term 2", academicYear: { name: "2026-2027" } }), "Term 2, 2026-2027");
  });
});

describe("invoice status", () => {
  test("unpaid until the due date, overdue the day after, in Kigali", () => {
    const invoice = { dueOn: day("2027-01-01"), paidOn: null };
    assert.equal(invoiceStatus(invoice, "2026-12-31"), "UNPAID");
    assert.equal(invoiceStatus(invoice, "2027-01-01"), "UNPAID");
    assert.equal(invoiceStatus(invoice, "2027-01-02"), "OVERDUE");
  });

  test("paid whatever the date", () => {
    assert.equal(invoiceStatus({ dueOn: day("2027-01-01"), paidOn: day("2027-02-10") }, "2027-03-01"), "PAID");
  });
});

describe("invoice history wording", () => {
  test("a creation lists nothing; an unchanged invoice is the same", () => {
    assert.deepEqual(describeChange(null, snapshot()), []);
    assert.ok(sameInvoice(snapshot(), snapshot()));
  });

  test("each changed field says before and after", () => {
    const after = snapshot({
      dueOn: "2027-01-15",
      term: null,
      notes: "Includes 1,000 SMS",
      lines: [
        { description: "Subscription, Term 1", quantity: 1, unitPrice: 300_000 },
        { description: "Extra SMS", quantity: 200, unitPrice: 15 },
      ],
      total: 303_000,
    });
    assert.deepEqual(describeChange(snapshot(), after), [
      "Term Term 1, 2026-2027 → none",
      "Due date 01/01/2027 → 15/01/2027",
      'Note: "Includes 1,000 SMS"',
      "Line added: Extra SMS, 200 × RWF 15",
      "Total RWF 300,000 → RWF 303,000",
    ]);
  });

  test("a changed price shows as one line removed and one added", () => {
    const after = snapshot({
      lines: [{ description: "Subscription, Term 1", quantity: 1, unitPrice: 350_000 }],
      total: 350_000,
    });
    assert.deepEqual(describeChange(snapshot(), after), [
      "Line removed: Subscription, Term 1, RWF 300,000",
      "Line added: Subscription, Term 1, RWF 350,000",
      "Total RWF 300,000 → RWF 350,000",
    ]);
  });

  test("the same lines reordered still count as a change", () => {
    const lines = [
      { description: "A", quantity: 1, unitPrice: 1 },
      { description: "B", quantity: 1, unitPrice: 1 },
    ];
    const before = snapshot({ lines, total: 2 });
    const after = snapshot({ lines: [lines[1]!, lines[0]!], total: 2 });
    assert.deepEqual(describeChange(before, after), ["Lines changed"]);
    assert.ok(!sameInvoice(before, after));
  });

  test("paying and unpaying are named", () => {
    const paid = snapshot({ paidOn: "2026-12-20" });
    assert.deepEqual(describeChange(snapshot(), paid), ["Paid on 20/12/2026"]);
    assert.deepEqual(describeChange(paid, snapshot()), ["No longer paid (was 20/12/2026)"]);
  });
});

describe("invoice schema", () => {
  test("accepts a typical invoice, francs with commas", () => {
    const parsed = invoiceSchema.safeParse(form());
    assert.ok(parsed.success);
    assert.deepEqual(parsed.data.lines, [{ description: "Subscription, Term 1", quantity: 1, unitPrice: 300_000 }]);
    assert.equal(parsed.data.termId, undefined);
    assert.equal(parsed.data.notes, undefined);
  });

  test("a line's errors are keyed by its place", () => {
    const parsed = invoiceSchema.safeParse(
      form({
        lines: JSON.stringify([
          { description: "Subscription", quantity: "1", unitPrice: "300000" },
          { description: "", quantity: "0", unitPrice: "1.5" },
        ]),
      }),
    );
    assert.ok(!parsed.success);
    const errors = invoiceFieldErrors(parsed.error);
    assert.ok(errors["lines.1.description"]);
    assert.ok(errors["lines.1.quantity"]);
    assert.ok(errors["lines.1.unitPrice"]);
    assert.equal(errors["lines.0.description"], undefined);
  });

  test("refuses no lines, a zero total, and a due date before the issue date", () => {
    const none = invoiceSchema.safeParse(form({ lines: "[]" }));
    assert.ok(!none.success && invoiceFieldErrors(none.error).lines);

    const free = invoiceSchema.safeParse(
      form({ lines: JSON.stringify([{ description: "Training", quantity: "1", unitPrice: "0" }]) }),
    );
    assert.ok(!free.success && invoiceFieldErrors(free.error).lines);

    const early = invoiceSchema.safeParse(form({ dueOn: "2026-12-01" }));
    assert.ok(!early.success && invoiceFieldErrors(early.error).dueOn);
  });

  test("a line at no charge is fine beside a paid one", () => {
    const parsed = invoiceSchema.safeParse(
      form({
        lines: JSON.stringify([
          { description: "Subscription", quantity: "1", unitPrice: "300000" },
          { description: "Training, included", quantity: "1", unitPrice: "0" },
        ]),
      }),
    );
    assert.ok(parsed.success);
  });

  test("refuses lines that are not JSON, and more than twenty", () => {
    assert.ok(!invoiceSchema.safeParse(form({ lines: "not json" })).success);
    const many = Array.from({ length: 21 }, () => ({ description: "Line", quantity: "1", unitPrice: "1" }));
    assert.ok(!invoiceSchema.safeParse(form({ lines: JSON.stringify(many) })).success);
  });

  test("a payment needs a real date", () => {
    assert.ok(markPaidSchema.safeParse({ invoiceId: "i1", paidOn: "2026-12-20" }).success);
    assert.ok(!markPaidSchema.safeParse({ invoiceId: "i1", paidOn: "20/12/2026" }).success);
  });
});
