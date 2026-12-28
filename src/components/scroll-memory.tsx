"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { markTraversal } from "@/lib/traversal";
import { adoptUser, isClampedRestoreScroll, load, reachable, recall, remember, shouldHandlePop, STORAGE_KEY, userKey, type Positions } from "@/lib/scroll-memory";

const WAIT_MS = 1500, STEP_MS = 50;
const addressKey = () => window.location.pathname + window.location.search;

/**
 * Returning to a page by Back or Forward puts its list back where it was (U01-09). The shell scrolls inside #main-content, which the browser does not
 * restore. The position is saved as the person scrolls (per address); on Back or Forward the new page is given up to 1.5 s to grow tall enough, then scrolled
 * there, and any touch, wheel or key press by the person ends the wait at once. A new visit by a link is left alone (it starts at the top, as before).
 */
export function ScrollMemory({ user }: { user?: string }) {
  const pathname = usePathname();
  const lastKeyRef = useRef("");
  // Before anything reads what the tab remembered (layout effects run before every passive effect): a different person than last time starts clean.
  useLayoutEffect(() => { adoptUser(window.sessionStorage, userKey(user)); }, [user]);
  useEffect(() => { lastKeyRef.current = addressKey(); }, [pathname]);
  useEffect(() => {
    lastKeyRef.current = addressKey();
    let positions: Positions = load(window.sessionStorage), frame = 0, timer: ReturnType<typeof setTimeout> | undefined;
    let clampedRestore: { key: string; target: number } | null = null;
    let main: HTMLElement | null = null;
    let observer: MutationObserver | null = null;
    const save = () => { try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(positions)); } catch { /* storage is a convenience only */ } };
    const stop = () => { if (timer) clearTimeout(timer); timer = undefined; clampedRestore = null; };
    const onScroll = () => {
      if (!main) return;
      // A page with nothing to scroll (the next screen's loading rows, still under this address) pulls the position to 0; that is not where the list was left.
      if (main.scrollHeight <= main.clientHeight) return;
      // Read now: by the time the frame runs the page may be empty, or the address the next one.
      const key = addressKey(), top = main.scrollTop;
      lastKeyRef.current = key;
      if (isClampedRestoreScroll(clampedRestore, key, top)) return;
      clampedRestore = null;
      cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { positions = remember(positions, key, top); save(); });
    };
    const restore = () => {
      stop();
      if (!main) return;
      const node = main;
      const key = addressKey(), top = recall(positions, key);
      if (top === null) return;
      const started = performance.now();
      const step = () => {
        if (addressKey() !== key) return;
        const canReach = reachable(top, node.scrollHeight, node.clientHeight);
        if (canReach || performance.now() - started > WAIT_MS) {
          clampedRestore = canReach ? null : { key, target: top };
          node.scrollTop = top;
          return;
        }
        timer = setTimeout(step, STEP_MS);
      };
      // The route changes after popstate; start on the next frame so the address and the first render are in place.
      timer = setTimeout(step, STEP_MS);
    };
    const attach = (element: HTMLElement) => {
      if (main === element) return;
      main = element;
      main.addEventListener("scroll", onScroll, { passive: true });
      for (const type of ["touchstart", "wheel", "keydown"] as const) main.addEventListener(type, stop, { passive: true });
    };
    const initial = document.getElementById("main-content");
    if (initial) attach(initial);
    else {
      observer = new MutationObserver(() => {
        const found = document.getElementById("main-content");
        if (found) { observer?.disconnect(); observer = null; attach(found); }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    const origPush = window.history.pushState.bind(window.history);
    const origReplace = window.history.replaceState.bind(window.history);
    const wrappedPush: typeof window.history.pushState = (data, unused, url) => { origPush(data, unused, url); lastKeyRef.current = addressKey(); };
    const wrappedReplace: typeof window.history.replaceState = (data, unused, url) => { origReplace(data, unused, url); lastKeyRef.current = addressKey(); };
    window.history.pushState = wrappedPush;
    window.history.replaceState = wrappedReplace;
    const onPop = () => {
      const nextKey = addressKey();
      if (!shouldHandlePop(lastKeyRef.current, nextKey)) return;
      lastKeyRef.current = nextKey;
      markTraversal();
      restore();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      observer?.disconnect();
      if (main) {
        main.removeEventListener("scroll", onScroll);
        for (const type of ["touchstart", "wheel", "keydown"] as const) main.removeEventListener(type, stop);
      }
      window.removeEventListener("popstate", onPop);
      if (window.history.pushState === wrappedPush) window.history.pushState = origPush;
      if (window.history.replaceState === wrappedReplace) window.history.replaceState = origReplace;
      cancelAnimationFrame(frame); stop();
    };
  }, []);
  return null;
}
