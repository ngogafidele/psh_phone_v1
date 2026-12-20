import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { api } from "./client";

/**
 * Loads `path` when the screen comes into view, and again on `reload` (pull
 * to refresh). The last good answer stays on screen while a reload runs or
 * fails, with the time it was fetched, so a weak connection never blanks the
 * screen. Nothing is written to the phone's storage.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<Date | null>(null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;

    const call = ++latest.current;
    setLoading(true);

    try {
      const result = await api<T>(path);

      if (call === latest.current) {
        setData(result);
        setError(null);
        setFetchedAt(new Date());
      }
    } catch (caught) {
      if (call === latest.current) {
        setError((caught as Error).message);
      }
    } finally {
      if (call === latest.current) {
        setLoading(false);
      }
    }
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { data, error, loading, fetchedAt, reload };
}
