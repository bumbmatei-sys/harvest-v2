"use client";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isChange } from "@/lib/data-changed";

/**
 * Nothing that was saved waits for a reload to appear (founder, 26 Dec 2026). The browser keeps pages it has shown, and Back draws the kept copy, so
 * after a change that copy is missing it. This one place sees every change the app sends, whichever form or button sent it:
 *  - the person is still on the page they changed: the kept pages are marked old, and read again on the next Back or Forward;
 *  - they have already moved on (a save on the way out): the page is read again at once.
 * router.refresh() is what drops Next's kept copies; it keeps scroll, filters and typed words. Opening a page by a link is unchanged.
 */
export function FreshPages() {
  const router = useRouter();
  const pathname = usePathname();
  const renderedPath = useRef(pathname);
  const dirty = useRef(false);
  const refreshing = useRef<string | null>(null);
  useLayoutEffect(() => { renderedPath.current = pathname; }, [pathname]);
  const flush = useCallback(() => {
    const target = refreshing.current;
    if (!target || target !== renderedPath.current || target !== window.location.pathname || !navigator.onLine) return;
    refreshing.current = null;
    dirty.current = false;
    router.refresh();
  }, [router]);
  useEffect(() => { flush(); }, [pathname, flush]);

  useEffect(() => {
    const send = window.fetch;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = (target: string) => {
      refreshing.current = target;
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        flush();
      });
    };
    const watched: typeof window.fetch = async (input, init) => {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const address = input instanceof Request ? input.url : String(input);
      if (!isChange(method, address, window.location.href)) return send.call(window, input, init);
      const from = window.location.pathname;
      const response = await send.call(window, input, init);
      if (response.ok && !response.redirected) {
        dirty.current = true;
        if (window.location.pathname !== from) refresh(window.location.pathname);
      }
      return response;
    };
    window.fetch = watched;
    // Same-page history is used by Settings and drawers. Let those controls finish their own URL and focus updates.
    const back = () => {
      if (dirty.current && window.location.pathname !== renderedPath.current) refresh(window.location.pathname);
    };
    window.addEventListener("popstate", back, true);
    window.addEventListener("online", flush);
    return () => {
      if (window.fetch === watched) window.fetch = send;
      window.removeEventListener("popstate", back, true);
      window.removeEventListener("online", flush);
      clearTimeout(timer);
    };
  }, [flush]);
  return null;
}
