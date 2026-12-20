import "server-only";

/**
 * The phone app's generic routes (added 2026-12-20 for full parity with the
 * website) look their work up here, so one route serves many screens:
 *
 *   GET  /api/mobile/v1/schools/{id}/views/{view}      a screen's data
 *   POST /api/mobile/v1/schools/{id}/actions/{action}  a website Server Action
 *   GET  /api/mobile/v1/schools/{id}/files/{...path}   a website download
 *   and the same three under /api/mobile/v1/system for System Monitors.
 *
 * A view does exactly what the website's page does before it renders: the
 * same access checks (`requireSchoolAccess`, `requireFeature`, the page's own
 * role checks) and the same `lib/queries` calls. An action calls the
 * website's own Server Action, so every rule it enforces holds for phones.
 * Nothing here is an authorization grant: names only select which existing,
 * already-guarded code runs.
 */

/** A request the phone sent badly (a missing or malformed argument): a 400. */
export class BadInput extends Error {}

/** Query-string or body arguments, read with these helpers. */
export class Args {
  constructor(private readonly values: Record<string, unknown>) {}

  static fromSearch(search: URLSearchParams) {
    const values: Record<string, unknown> = {};

    for (const [key, value] of search) {
      values[key] = value;
    }

    return new Args(values);
  }

  has(name: string) {
    const value = this.values[name];

    return value !== undefined && value !== null && value !== "";
  }

  /** A required string. */
  str(name: string): string {
    const value = this.values[name];

    if (typeof value === "string" && value.trim() !== "") {
      return value;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }

    throw new BadInput(`Missing ${name}.`);
  }

  /** An optional string, or undefined. */
  opt(name: string): string | undefined {
    return this.has(name) ? this.str(name) : undefined;
  }

  /** A required whole number. */
  int(name: string): number {
    const value = Number(this.values[name]);

    if (!Number.isInteger(value)) {
      throw new BadInput(`Missing ${name}.`);
    }

    return value;
  }

  optInt(name: string): number | undefined {
    return this.has(name) ? this.int(name) : undefined;
  }

  bool(name: string): boolean {
    const value = this.values[name];

    return value === true || value === "true" || value === "1" || value === "on";
  }

  /** The raw value, for actions that take a structured input and check it themselves. */
  raw(name: string): unknown {
    return this.values[name];
  }

  /** One of `allowed`, or undefined. */
  pick<T extends string>(name: string, allowed: readonly T[]): T | undefined {
    const value = this.values[name];

    return allowed.includes(value as T) ? (value as T) : undefined;
  }
}

export type SchoolViewContext = { schoolId: string; args: Args };
export type SchoolView = (context: SchoolViewContext) => Promise<unknown>;

export type SystemViewContext = { args: Args };
export type SystemView = (context: SystemViewContext) => Promise<unknown>;

export type ActionInput = {
  /** What a website form would have sent. */
  form: FormData;
  /** Ids and structured inputs the website passes as arguments, not form fields. */
  args: Args;
};

export type SchoolAction = (schoolId: string, input: ActionInput) => Promise<unknown>;
export type SystemAction = (input: ActionInput) => Promise<unknown>;
