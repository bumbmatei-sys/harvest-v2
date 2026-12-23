"use client";
import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * The address of a list with an open conversation (Social inbox, Email): opening one from the list adds a history step, so Back (the browser's and Android's)
 * closes it instead of leaving the page; every other change replaces the address. Closing on screen takes that step back. `key` names the open one.
 */
export function useThreadAddress(key: string) {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams(), opened = useRef(false), open = Boolean(params.get(key));
  useEffect(() => { if (!open) opened.current = false; }, [open]);
  return useCallback((next: Record<string, string | null>) => {
    const query = new URLSearchParams(params.toString());
    for (const [name, value] of Object.entries(next)) { if (value) query.set(name, value); else query.delete(name); }
    const text = query.toString();
    if (text === params.toString()) return;
    const href = text ? `${pathname}?${text}` : pathname;
    if (!params.get(key) && query.get(key)) { opened.current = true; router.push(href, { scroll: false }); }
    else if (params.get(key) && !query.get(key) && opened.current && Object.keys(next).length === 1) { opened.current = false; router.back(); }
    else router.replace(href, { scroll: false });
  }, [key, params, pathname, router]);
}
