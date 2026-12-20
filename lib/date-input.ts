// No imports, so the unit tests can load this under plain node.

/**
 * Typed dates, as people in Rwanda write them: day first, DD/MM/YYYY.
 *
 * Forms and schemas keep working in "YYYY-MM-DD" (what a date input submits,
 * see `dateString` in lib/schemas/students.ts); these helpers only translate
 * between that and what is shown and typed.
 */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const TYPED = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** "2010-03-12" -> "12/03/2010"; anything else -> "". */
export function isoToTypedDate(value: string) {
  const match = ISO.exec(value);

  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/**
 * "12/03/2010" or "1/3/2010" -> "2010-03-12" / "2010-03-01", or null when it
 * is not a real day (31/02/2010, 00/01/2010, or not finished typing).
 */
export function typedDateToIso(value: string): string | null {
  const match = TYPED.exec(value.trim());

  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Shapes what is being typed, given what was there before:
 *
 * - digits alone get their slashes: "12032010" -> "12/03/2010"
 * - "-", "." and spaces count as slashes: "12.03.2010" -> "12/03/2010"
 * - a pasted "2010-03-12" is turned round
 * - deleting is left alone, so a slash can be backspaced over
 */
export function shapeTypedDate(next: string, previous: string) {
  if (ISO.test(next.trim())) {
    return isoToTypedDate(next.trim());
  }

  const cleaned = next.replace(/[.\- ]/g, "/").replace(/[^\d/]/g, "");

  if (cleaned.length < previous.length) {
    return cleaned;
  }

  if (!cleaned.includes("/")) {
    const digits = cleaned.slice(0, 8);

    return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)]
      .filter(Boolean)
      .join("/");
  }

  const parts = cleaned.split("/").slice(0, 3);

  // Typing on past a full day or month starts the next part: after the
  // slashes added above, "12/03" + "2" is "12/032", meant as "12/03/2".
  for (let index = 0; index < 2 && index < parts.length; index++) {
    if (parts[index]!.length > 2 && index === parts.length - 1) {
      parts.push(parts[index]!.slice(2));
      parts[index] = parts[index]!.slice(0, 2);
    }
  }

  return parts
    .slice(0, 3)
    .map((part, index) => part.slice(0, index < 2 ? 2 : 4))
    .join("/");
}

/*
 * Typed times, 24-hour, as HH:MM. Kigali has one zone and no daylight saving,
 * so a time of day needs nothing more than this.
 */

const TIME = /^(\d{1,2}):(\d{2})$/;

/** "8:30" or "08:30" -> "08:30"; null for anything that is not a real time. */
export function typedTimeToHhmm(value: string): string | null {
  const match = TIME.exec(value.trim());

  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) {
    return null;
  }

  return `${String(hours).padStart(2, "0")}:${match[2]}`;
}

/**
 * Shapes a time being typed: "0830" -> "08:30", "." and "h" count as the
 * colon ("8.30", "8h30"), and deleting is left alone.
 */
export function shapeTypedTime(next: string, previous: string) {
  const cleaned = next.replace(/[.hH\- ]/g, ":").replace(/[^\d:]/g, "");

  if (cleaned.length < previous.length) {
    return cleaned;
  }

  if (!cleaned.includes(":")) {
    const digits = cleaned.slice(0, 4);

    return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
  }

  const [hours = "", minutes = ""] = cleaned.split(":");

  return `${hours.slice(0, 2)}:${minutes.slice(0, 2)}`;
}

/**
 * "2026-11-26T08:30" (what a datetime-local input submits) <-> the date and
 * time typed separately. `joinDateTime` gives null until both halves are real.
 */
export function splitDateTime(value: string) {
  const [date = "", time = ""] = value.split("T");

  return { typedDate: isoToTypedDate(date), typedTime: time.slice(0, 5) };
}

export function joinDateTime(typedDate: string, typedTime: string): string | null {
  const date = typedDateToIso(typedDate);
  const time = typedTimeToHhmm(typedTime);

  return date && time ? `${date}T${time}` : null;
}
