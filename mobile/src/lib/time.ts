/**
 * Kigali time. Rwanda keeps UTC+2 all year (no daylight saving), and the
 * server reads permission times as Kigali wall-clock "YYYY-MM-DDTHH:mm", so
 * the app works in that zone whatever the phone's own setting is.
 */
const OFFSET_MS = 2 * 60 * 60 * 1000;

const pad = (value: number) => String(value).padStart(2, "0");

/** The Kigali wall-clock parts of a moment. */
function kigali(date: Date) {
  const shifted = new Date(date.getTime() + OFFSET_MS);

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

/** "2026-12-20T14:05", what the server expects for a permission's times. */
export function toKigaliDateTime(date: Date): string {
  const k = kigali(date);

  return `${k.year}-${pad(k.month)}-${pad(k.day)}T${pad(k.hours)}:${pad(k.minutes)}`;
}

/** "2026-12-20", what the server expects for the day of a violation. */
export function toKigaliDate(date: Date): string {
  return toKigaliDateTime(date).slice(0, 10);
}

/**
 * A typed "2026-12-20 14:05" (or with a T) read as Kigali time, or null when it
 * is not a real date and time.
 */
export function parseKigaliDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(value.trim());

  if (!match) {
    return null;
  }

  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi) - OFFSET_MS);
  const back = kigali(date);

  return back.year === y && back.month === mo && back.day === d && back.hours === h && back.minutes === mi
    ? date
    : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "14:05" today, "Yesterday 14:05", or "3 Dec 14:05", in Kigali time. */
export function formatKigali(iso: string | Date, now: Date = new Date()): string {
  const date = typeof iso === "string" ? new Date(iso) : iso;
  const k = kigali(date);
  const time = `${pad(k.hours)}:${pad(k.minutes)}`;
  const today = toKigaliDate(now);
  const yesterday = toKigaliDate(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  const tomorrow = toKigaliDate(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const day = toKigaliDate(date);

  if (day === today) return time;
  if (day === yesterday) return `Yesterday ${time}`;
  if (day === tomorrow) return `Tomorrow ${time}`;

  return `${k.day} ${MONTHS[k.month - 1]} ${time}`;
}

/** Tomorrow at a given Kigali hour, for the "Tomorrow 8:00" choice. */
export function tomorrowAt(hour: number, now: Date = new Date()): Date {
  const k = kigali(now);

  return new Date(Date.UTC(k.year, k.month - 1, k.day + 1, hour, 0) - OFFSET_MS);
}
