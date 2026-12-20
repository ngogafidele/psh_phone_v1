/**
 * The website's ways of writing dates and numbers (lib/format.ts there), in
 * Kigali time whatever the phone's own setting is.
 */
const OFFSET_MS = 2 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shifted(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;

  return new Date(date.getTime() + OFFSET_MS);
}

/** "20 Dec 2026". Dates the website stores at midnight UTC read the same. */
export function fmtDate(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = typeof value === "string" && value.length === 10 ? new Date(`${value}T00:00:00Z`) : shifted(value);

  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** A plain day stored at midnight UTC (a date of birth, a term's start), without a time zone shift. */
export function fmtDay(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);

  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "20 Dec 2026, 14:05" in Kigali. */
export function fmtDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = shifted(value);
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

/** "YYYY-MM-DD" of a stored date, for a form's date box. */
export function isoDay(value: string | null | undefined) {
  return value ? value.slice(0, 10) : "";
}

export function fmtNumber(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";

  return value.toLocaleString("en-US");
}

export function plural(count: number, one: string, many: string) {
  return `${fmtNumber(count)} ${count === 1 ? one : many}`;
}

/** "RWF 12,000". */
export function fmtMoney(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";

  return `RWF ${Number(value).toLocaleString("en-US")}`;
}

/** Minutes after midnight as "07:30". */
export function fmtMinute(value: number) {
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}

export const WEEKDAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
