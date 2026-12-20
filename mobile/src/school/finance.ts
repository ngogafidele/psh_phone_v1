import type { FieldSpec } from "../ui/forms";

export const FINANCE_CATEGORIES = [
  { value: "HOSTING", label: "Hosting" },
  { value: "SMS", label: "SMS" },
  { value: "SALARIES", label: "Salaries" },
  { value: "MARKETING", label: "Marketing" },
  { value: "TRANSPORT", label: "Transport" },
  { value: "EQUIPMENT", label: "Equipment" },
  { value: "SUBSCRIPTIONS", label: "Subscriptions" },
  { value: "OTHER", label: "Other" },
];

export function categoryLabel(value: string) {
  return FINANCE_CATEGORIES.find((category) => category.value === value)?.label ?? value;
}

const PARTS = { 1: "sep-dec", 2: "jan-apr", 3: "may-aug" } as const;

/** "sep-dec-2026", "jan-apr-2027": as the website names a budget period. */
export function periodSlug(startYear: number, part: 1 | 2 | 3) {
  return `${PARTS[part]}-${part === 1 ? startYear : startYear + 1}`;
}

/** Today's period, from the phone's clock in Kigali. */
export function currentPeriodSlug(now = new Date()) {
  const kigali = new Date(now.getTime() + 2 * 3600 * 1000);
  const month = kigali.getUTCMonth() + 1;
  const year = kigali.getUTCFullYear();
  const part = month >= 9 ? 1 : month >= 5 ? 3 : 2;

  return periodSlug(part === 1 ? year : year - 1, part);
}

export function schoolChoice(schools: { id: string; name: string }[], label = "School (optional)"): FieldSpec {
  return { name: "schoolId", label, kind: "select", options: [{ value: "", label: "No school" }, ...schools.map((s) => ({ value: s.id, label: s.name }))] };
}
