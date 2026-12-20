import "server-only";

import { ACTION_DENIAL, failure, notFound } from "@/lib/mobile/route";
import { Args, BadInput, type ActionInput } from "@/lib/mobile/registry";
import { toJsonText } from "@/lib/mobile/serialize";

/**
 * The bodies of the generic phone routes (lib/mobile/registry.ts), shared by
 * the school and system routes.
 */

const NO_STORE = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };

export function jsonOf(body: unknown, status = 200) {
  return new Response(toJsonText(body), { status, headers: NO_STORE });
}

/** Runs a view, answering 404 for an unknown name and 400 for a bad argument. */
export async function runView<C>(view: ((context: C) => Promise<unknown>) | undefined, context: C) {
  if (!view) {
    return notFound();
  }

  try {
    const data = await view(context);

    return data === null ? notFound() : jsonOf({ ok: true, data });
  } catch (error) {
    if (error instanceof BadInput) {
      return failure(400, error.message, { code: "bad_input" });
    }

    throw error;
  }
}

const JSON_LIMIT = 512 * 1024;
const UPLOAD_LIMIT = 12 * 1024 * 1024;

/**
 * The phone sends either JSON `{ fields, args }` or, when it uploads a file,
 * multipart form data whose `_args` entry holds the JSON args. `fields` are
 * what the website's form would have posted; arrays repeat the key, as a form
 * with several checkboxes of one name does.
 */
export async function readActionInput(request: Request): Promise<ActionInput | null> {
  const type = request.headers.get("content-type") ?? "";
  const declared = Number(request.headers.get("content-length") ?? 0);

  if (type.startsWith("multipart/form-data")) {
    if (declared > UPLOAD_LIMIT) {
      return null;
    }

    let incoming: FormData;

    try {
      incoming = await request.formData();
    } catch {
      return null;
    }

    const form = new FormData();
    let args: Record<string, unknown> = {};

    for (const [key, value] of incoming) {
      if (key === "_args" && typeof value === "string") {
        try {
          const parsed: unknown = JSON.parse(value);
          args = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
        } catch {
          return null;
        }
      } else {
        form.append(key, value);
      }
    }

    return { form, args: new Args(args) };
  }

  if (declared > JSON_LIMIT) {
    return null;
  }

  let body: Record<string, unknown> = {};

  try {
    const text = await request.text();

    if (Buffer.byteLength(text, "utf8") > JSON_LIMIT) {
      return null;
    }

    if (text.trim() !== "") {
      const parsed: unknown = JSON.parse(text);

      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return null;
      }

      body = parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }

  const form = new FormData();
  const fields = (body.fields ?? {}) as Record<string, unknown>;

  for (const [key, value] of Object.entries(fields)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === "string") {
        form.append(key, item);
      } else if (typeof item === "number" && Number.isFinite(item)) {
        form.append(key, String(item));
      } else if (typeof item === "boolean") {
        // A checked checkbox posts "on"; an unchecked one posts nothing.
        if (item) {
          form.append(key, "on");
        }
      }
    }
  }

  const args = typeof body.args === "object" && body.args !== null ? (body.args as Record<string, unknown>) : {};

  return { form, args: new Args(args) };
}

/** Texts the Server Actions answer a refused school or record with. */
const DENIALS = new Set([ACTION_DENIAL, "You do not have access to this school.", "That was not found."]);

/**
 * Runs an action and answers `{ ok: true, result }` with the action's own
 * result, whatever it says, so the phone can show its message, field errors
 * or confirmation question exactly as the website's form does. A refused
 * school answers 404, like the website.
 */
export async function runAction(run: ((input: ActionInput) => Promise<unknown>) | undefined, request: Request) {
  if (!run) {
    return notFound();
  }

  const input = await readActionInput(request);

  if (!input) {
    return failure(400, "That request could not be read. Check the details and try again.", { code: "bad_input" });
  }

  try {
    const result = await run(input);

    if (
      result &&
      typeof result === "object" &&
      (result as { ok?: unknown }).ok === false &&
      DENIALS.has(String((result as { error?: unknown }).error))
    ) {
      return notFound();
    }

    return jsonOf({ ok: true, result: result ?? { ok: true } });
  } catch (error) {
    if (error instanceof BadInput) {
      return failure(400, error.message, { code: "bad_input" });
    }

    throw error;
  }
}

/**
 * A website Route Handler. Its params type varies by route; `never` accepts
 * them all, and `runFile` supplies the params its pattern matched.
 */
export type RouteHandler = (request: Request, context: { params: Promise<never> }) => Promise<Response> | Response;

/** A website download route, by its path below /schools/{id} or /system. */
export type FileRoute = { pattern: string; handler: RouteHandler };

function match(pattern: string, path: string[]): Record<string, string> | null {
  const parts = pattern.split("/");

  if (parts.length !== path.length) {
    return null;
  }

  const params: Record<string, string> = {};

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index]!;
    const value = path[index]!;

    if (part.startsWith(":")) {
      params[part.slice(1)] = value;
    } else if (part !== value) {
      return null;
    }
  }

  return params;
}

/**
 * Runs the website's own download route for `path`, with the phone's user
 * set, so it checks access, builds and names the file exactly as for the
 * website. The query string is passed on unchanged.
 */
export async function runFile(
  routes: readonly FileRoute[],
  request: Request,
  path: string[],
  base: { prefix: string; params: Record<string, string> },
) {
  // A fixed segment wins over a placeholder: students/list/export is the
  // list's download, not a student with the id "list".
  const ordered = [...routes].sort(
    (a, b) => a.pattern.split(":").length - b.pattern.split(":").length,
  );

  for (const route of ordered) {
    const params = match(route.pattern, path);

    if (params) {
      const incoming = new URL(request.url);
      const target = new URL(`${base.prefix}/${path.map(encodeURIComponent).join("/")}${incoming.search}`, incoming.origin);
      const forwarded = new Request(target, { method: "GET", headers: request.headers });

      const context = { params: Promise.resolve({ ...base.params, ...params }) } as unknown as { params: Promise<never> };

      return route.handler(forwarded, context);
    }
  }

  return notFound();
}
