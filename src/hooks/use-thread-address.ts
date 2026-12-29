"use client";
import { useCallback, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { historyOwnsMark, mergedHistoryState, withoutHarvestMarks, withoutHistoryKey } from "@/lib/back-layers";

const threadMark = "harvestThread";
let threadSerial = 0;

/**
 * The address of a list with an open conversation (Social inbox, Email): opening one from the list adds a history step, so Back (the browser's and Android's)
 * closes it instead of leaving the page; every other change replaces the address. Closing on screen takes that step back only when this hook still owns the top mark. `key` names the open one.
 */
export function useThreadAddress(key: string) {
  const pathname = usePathname(), params = useSearchParams(), opened = useRef<string | null>(null), open = Boolean(params.get(key));
  useEffect(() => { if (!open) opened.current = null; }, [open]);
  return useCallback((next: Record<string, string | null>) => {
    const query = new URLSearchParams(params.toString());
    for (const [name, value] of Object.entries(next)) { if (value) query.set(name, value); else query.delete(name); }
    const text = query.toString();
    if (text === params.toString()) return;
    const href = text ? `${pathname}?${text}` : pathname;
    if (!params.get(key) && query.get(key)) {
      const token = `${Date.now().toString(36)}-${++threadSerial}`;
      opened.current = token;
      window.history.pushState(mergedHistoryState(withoutHarvestMarks(window.history.state), { [threadMark]: token }), "", href);
    } else if (params.get(key) && !query.get(key) && Object.keys(next).length === 1) {
      const token = opened.current;
      opened.current = null;
      if (token !== null && historyOwnsMark(window.history.state, threadMark, token)) window.history.back();
      else window.history.replaceState(withoutHistoryKey(window.history.state, threadMark), "", href);
    } else window.history.replaceState(mergedHistoryState(window.history.state), "", href);
  }, [key, params, pathname]);
}
