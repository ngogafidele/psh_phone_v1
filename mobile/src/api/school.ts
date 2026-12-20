import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { API_BASE } from "../config";
import { api, apiUpload, authorizedHeaders, ApiError } from "./client";

/**
 * The phone's side of the generic routes (see lib/mobile/registry.ts in the
 * web app): a screen's data by view name, a website action by name, and the
 * website's own downloads. Every rule is the server's; the app only asks.
 */

export type Area = { kind: "school"; schoolId: string } | { kind: "system" };

export const schoolArea = (schoolId: string): Area => ({ kind: "school", schoolId });
export const SYSTEM: Area = { kind: "system" };

function base(area: Area) {
  return area.kind === "school" ? `/schools/${encodeURIComponent(area.schoolId)}` : "/system";
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export function queryString(query: Query = {}) {
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);

  return params.length > 0 ? `?${params.join("&")}` : "";
}

export async function loadView<T>(area: Area, view: string, query: Query = {}): Promise<T> {
  const body = await api<{ ok: true; data: T }>(`${base(area)}/views/${encodeURIComponent(view)}${queryString(query)}`);

  return body.data;
}

/**
 * Loads a view when the screen comes into view and on `reload` (pull to
 * refresh), keeping the last good answer on screen while a reload runs or
 * fails, so a weak connection never blanks the screen.
 */
export function useView<T>(area: Area | null, view: string, query: Query = {}) {
  const key = area ? `${base(area)}/${view}${queryString(query)}` : null;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null);
  const latest = useRef(0);
  const queryRef = useRef(query);
  queryRef.current = query;

  const reload = useCallback(async () => {
    if (!area || !key) return;

    const call = ++latest.current;
    setLoading(true);

    try {
      const result = await loadView<T>(area, view, queryRef.current);

      if (call === latest.current) {
        setData(result);
        setError(null);
        setFetchedAt(new Date());
      }
    } catch (caught) {
      if (call === latest.current) {
        setError(caught instanceof ApiError ? caught : new ApiError((caught as Error).message, 0));
      }
    } finally {
      if (call === latest.current) {
        setLoading(false);
      }
    }
    // `key` stands for area, view and query together.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { data, error, loading, fetchedAt, reload };
}

/** What a website form posts: text, numbers, ticked boxes, and lists of choices. */
export type Fields = Record<string, string | number | boolean | string[] | null | undefined>;

/** The action's own result: `ok`, and its message, field errors or data. */
export type ActionResult = {
  ok: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  [key: string]: unknown;
};

export async function runAction<R extends ActionResult = ActionResult>(
  area: Area,
  action: string,
  input: { fields?: Fields; args?: Record<string, unknown> } = {},
): Promise<R> {
  const body = await api<{ ok: true; result: R }>(`${base(area)}/actions/${encodeURIComponent(action)}`, {
    method: "POST",
    body: { fields: input.fields ?? {}, args: input.args ?? {} },
  });

  return body.result;
}

export type PickedFile = { uri: string; name: string; mimeType?: string | null };

/** An action that takes a file, sent as the website's form would send it. */
export async function runUploadAction<R extends ActionResult = ActionResult>(
  area: Area,
  action: string,
  input: { file?: { field: string; picked: PickedFile }; files?: { field: string; picked: PickedFile }[]; fields?: Fields; args?: Record<string, unknown> },
): Promise<R> {
  const form = new FormData();

  for (const [key, value] of Object.entries(input.fields ?? {})) {
    if (value === undefined || value === null) continue;

    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item === "boolean") {
        if (item) form.append(key, "on");
      } else {
        form.append(key, String(item));
      }
    }
  }

  for (const file of [...(input.file ? [input.file] : []), ...(input.files ?? [])]) {
    // React Native's FormData sends a local file from its uri.
    form.append(file.field, {
      uri: file.picked.uri,
      name: file.picked.name,
      type: file.picked.mimeType ?? "application/octet-stream",
    } as unknown as Blob);
  }

  form.append("_args", JSON.stringify(input.args ?? {}));

  const body = await apiUpload<{ ok: true; result: R }>(`${base(area)}/actions/${encodeURIComponent(action)}`, form);

  return body.result;
}

/** Reads one of the website's JSON GET routes through the files route (the support chat's). */
export async function loadFileJson<T>(area: Area, path: string, query: Query = {}): Promise<T> {
  return api<T>(`${base(area)}/files/${path}${queryString(query)}`);
}

/** The address of a website file for the phone, e.g. for a support picture. */
export function fileUrl(area: Area, path: string, query: Query = {}) {
  return `${API_BASE}${base(area)}/files/${path}${queryString(query)}`;
}

function fileNameFrom(disposition: string | undefined, fallback: string) {
  const star = disposition?.match(/filename\*=UTF-8''([^;]+)/i);
  const plain = disposition?.match(/filename="?([^";]+)"?/i);
  const raw = star ? decodeURIComponent(star[1]!) : plain ? plain[1]! : fallback;

  return raw.replace(/[\\/:*?"<>|]+/g, "-");
}

/**
 * Downloads a file the website builds (a PDF or an Excel workbook), named as
 * the website names it, and opens the phone's share sheet so it can be saved,
 * printed or sent. It is written to the app's cache, which the phone clears.
 */
export async function downloadAndShare(area: Area, path: string, query: Query = {}) {
  const url = fileUrl(area, path, query);
  const headers = await authorizedHeaders();
  const probe = await fetch(url, { method: "GET", headers });

  if (!probe.ok) {
    let message = "That file could not be made. Try again in a moment.";

    try {
      const body = (await probe.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      if (probe.status === 404) message = "That file is not available to your account.";
    }

    throw new ApiError(message, probe.status);
  }

  const type = probe.headers.get("content-type") ?? "application/octet-stream";
  const extension = type.includes("pdf") ? "pdf" : type.includes("spreadsheet") ? "xlsx" : "bin";
  const name = fileNameFrom(probe.headers.get("content-disposition") ?? undefined, `download.${extension}`);
  const bytes = new Uint8Array(await probe.arrayBuffer());
  const file = new File(Paths.cache, name);

  if (file.exists) {
    file.delete();
  }

  file.create();
  file.write(bytes);

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: type, dialogTitle: name });
  }

  return name;
}
