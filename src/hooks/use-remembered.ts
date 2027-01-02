"use client";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { recallView, rememberView } from "@/lib/remembered-view";

type Value = string | boolean | readonly string[];
const subscribe = () => () => {};
const storage = () => { try { return window.sessionStorage; } catch { return undefined; } };

/**
 * State a list keeps for this tab (search, filter, tab): coming back to the list finds it as it was left. Keyed by the page's path, so each ministry
 * has its own. `allowed` limits a stored choice to the values the screen has; anything else is ignored.
 */
export function useRemembered<T extends Value>(name: string, initial: T, allowed?: readonly string[]): [T, (next: T | ((current: T) => T)) => void] {
  const key = `${usePathname()}#${name}`;
  // Null while the server renders and during hydration, so both draw the initial value; the stored one follows at once.
  const stored = useSyncExternalStore(subscribe, () => { try { return storage()?.getItem(`hv:view:${key}`) ?? null; } catch { return null; } }, () => null);
  const [own, setOwn] = useState<T | undefined>(undefined);
  const value = useMemo(() => {
    if (own !== undefined) return own;
    if (stored === null) return initial;
    const one = (item: unknown) => typeof item === "string" && (allowed ? allowed.includes(item) : item.length <= 200);
    const fits = (kept: unknown) => Array.isArray(initial) ? Array.isArray(kept) && kept.length <= 40 && kept.every(one) : typeof initial === "boolean" ? typeof kept === "boolean" : one(kept);
    return recallView<T>({ getItem: () => stored }, key, { safeParse: (kept) => fits(kept) ? { success: true, data: kept as T } : { success: false } }) ?? initial;
    // `initial` and `allowed` are constants of the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [own, stored, key]);
  const set = useCallback((next: T | ((current: T) => T)) => {
    const result = typeof next === "function" ? (next as (current: T) => T)(value) : next;
    setOwn(result);
    rememberView(storage(), key, result === initial || result === "" ? null : result);
  }, [value, key, initial]);
  return [value, set];
}
