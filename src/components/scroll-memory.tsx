"use client";
import { useEffect, useLayoutEffect } from "react";
import { markTraversal } from "@/lib/traversal";
import { adoptUser, load, reachable, recall, remember, STORAGE_KEY, userKey, type Positions } from "@/lib/scroll-memory";

const WAIT_MS = 1500, STEP_MS = 50;
const addressKey = () => window.location.pathname + window.location.search;

/**
 * Returning to a page by Back or Forward puts its list back where it was (U01-09). The shell scrolls inside #main-content, which the browser does not
 * restore. The position is saved as the person scrolls (per address); on Back or Forward the new page is given up to 1.5 s to grow tall enough, then scrolled
 * there, and any touch, wheel or key press by the person ends the wait at once. A new visit by a link is left alone (it starts at the top, as before).
 */
export function ScrollMemory({ user }: { user?: string }) {
  // Before anything reads what the tab remembered (layout effects run before every passive effect): a different person than last time starts clean.
  useLayoutEffect(() => { adoptUser(window.sessionStorage, userKey(user)); }, [user]);
  useEffect(() => {
    const main = document.getElementById("main-content");
    if (!main) return;
    let positions: Positions = load(window.sessionStorage), frame = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => { try { window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(positions)); } catch { /* storage is a convenience only */ } };
    const onScroll = () => {
      // A page with nothing to scroll (the next screen's loading rows, still under this address) pulls the position to 0; that is not where the list was left.
      if (main.scrollHeight <= main.clientHeight) return;
      // Read now: by the time the frame runs the page may be empty, or the address the next one.
      const key = addressKey(), top = main.scrollTop;
      cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { positions = remember(positions, key, top); save(); }); };
    const stop = () => { if (timer) clearTimeout(timer); timer = undefined; };
    const restore = () => {
      stop();
      const key = addressKey(), top = recall(positions, key);
      if (top === null) return;
      const started = performance.now();
      const step = () => {
        if (addressKey() !== key) return;
        if (reachable(top, main.scrollHeight, main.clientHeight) || performance.now() - started > WAIT_MS) { main.scrollTop = top; return; }
        timer = setTimeout(step, STEP_MS);
      };
      // The route changes after popstate; start on the next frame so the address and the first render are in place.
      timer = setTimeout(step, STEP_MS);
    };
    const onPop = () => { markTraversal(); restore(); };
    main.addEventListener("scroll", onScroll, { passive: true });
    for (const type of ["touchstart", "wheel", "keydown"] as const) main.addEventListener(type, stop, { passive: true });
    window.addEventListener("popstate", onPop);
    return () => {
      main.removeEventListener("scroll", onScroll);
      for (const type of ["touchstart", "wheel", "keydown"] as const) main.removeEventListener(type, stop);
      window.removeEventListener("popstate", onPop);
      cancelAnimationFrame(frame); stop();
    };
  }, []);
  return null;
}
