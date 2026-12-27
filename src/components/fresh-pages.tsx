"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { dataChangedEvent, isChange } from "@/lib/data-changed";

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
  useLayoutEffect(() => { renderedPath.current = pathname; }, [pathname]);
  useEffect(() => {
    const send = window.fetch;
    let old = false, timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer !== undefined) return;
      // Let Next restore the history entry and batch writes that settle in the same turn.
      timer = setTimeout(() => {
        timer = undefined;
        old = false;
        router.refresh();
      });
    };
    const watched: typeof window.fetch = async (input, init) => {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const address = input instanceof Request ? input.url : String(input);
      if (!isChange(method, address, window.location.href)) return send.call(window, input, init);
      const from = window.location.pathname;
      const response = await send.call(window, input, init);
      if (response.ok && !response.redirected) {
        old = true;
        if (window.location.pathname !== from) refresh();
        window.dispatchEvent(new Event(dataChangedEvent));
      }
      return response;
    };
    window.fetch = watched;
    // Same-page history is used by Settings and drawers. Let those controls finish their own URL and focus updates.
    const back = () => { if (old && window.location.pathname !== renderedPath.current) refresh(); };
    window.addEventListener("popstate", back, true);
    return () => { if (window.fetch === watched) window.fetch = send; window.removeEventListener("popstate", back, true); clearTimeout(timer); };
  }, [router]);
  return null;
}
