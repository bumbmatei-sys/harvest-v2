"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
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
  useEffect(() => {
    const send = window.fetch;
    let old = false, timer: ReturnType<typeof setTimeout> | undefined;
    const watched: typeof window.fetch = async (input, init) => {
      const from = window.location.pathname;
      const response = await send.call(window, input, init);
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (response.ok && isChange(method, input instanceof Request ? input.url : String(input), window.location.href)) {
        if (window.location.pathname === from) old = true; else router.refresh();
        window.dispatchEvent(new Event(dataChangedEvent));
      }
      return response;
    };
    window.fetch = watched;
    // After the router has put the kept page back, not before: hence the next turn.
    const back = () => { if (!old) return; old = false; clearTimeout(timer); timer = setTimeout(() => router.refresh()); };
    window.addEventListener("popstate", back);
    return () => { if (window.fetch === watched) window.fetch = send; window.removeEventListener("popstate", back); clearTimeout(timer); };
  }, [router]);
  return null;
}
