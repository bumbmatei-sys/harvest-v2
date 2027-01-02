"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { emptyPrefs, parsePrefs, readPrefs, toggleFavorite, touchViewed, writePrefs } from "@/lib/form-prefs";

/** Per-browser Favorites and Recents for CRM forms, shared between the forms list and the form editor. */
export function useFormPrefs(tenantId: string) {
  const subscribe = useCallback((notify: () => void) => {
    window.addEventListener("harvest-form-prefs", notify);
    window.addEventListener("storage", notify);
    return () => {
      window.removeEventListener("harvest-form-prefs", notify);
      window.removeEventListener("storage", notify);
    };
  }, []);
  const raw = useSyncExternalStore(subscribe, () => readPrefs(tenantId), () => null);
  const prefs = useMemo(() => (raw ? parsePrefs(raw) : emptyPrefs), [raw]);
  const favorite = useCallback((id: string) => writePrefs(tenantId, toggleFavorite(parsePrefs(readPrefs(tenantId)), id)), [tenantId]);
  const opened = useCallback((id: string) => writePrefs(tenantId, touchViewed(parsePrefs(readPrefs(tenantId)), id, Date.now())), [tenantId]);
  return { prefs, favorite, opened };
}
