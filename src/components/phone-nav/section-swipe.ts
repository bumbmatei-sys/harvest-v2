"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { PhoneTab } from "@/lib/navigation";
import {
  COMMIT_MAX_MS, IOS_EASE, SPRING_BACK_MS, blockReason, decideRelease, directionOf, dragOffset, dragProgress, hasNeighbour, lerp, lockAxis,
  releaseVelocity, scrollToReveal, type Axis, type Sample, type SwipeNode,
} from "@/lib/section-swipe";

/**
 * Phone section swipe (interaction only, on the approved tabs7 section pills of PR 375's phone menu): the main content follows the finger
 * sideways, the pill highlight slides with it, and a release past the thresholds in src/lib/section-swipe.ts opens the neighbouring section with a
 * directional slide (View Transitions where the browser has them, a CSS slide-in otherwise). Every frame writes transforms through refs; React
 * state never changes while a finger is down. Phones only (below lg), and only while the open tab has two or more sections.
 */
type Pill = { left: number; width: number };
type Drag = {
  id: number; x0: number; y0: number; axis: Axis; dx: number; samples: Sample[]; width: number; index: number; count: number;
  pills: Pill[]; scroll0: number; reveal: Map<number, number>; reduced: boolean; frame: number;
};
type Pending = { path: string; resolve: () => void };
export type SectionSwipe = {
  enabled: boolean;
  /** Callback refs for the swipe surface (main), the pill row and the sliding highlight. */
  attachSurface: (node: HTMLElement | null) => void;
  attachList: (node: HTMLUListElement | null) => void;
  attachIndicator: (node: HTMLLIElement | null) => void;
  /** A pill tap: the same directional slide as a swipe. Modified clicks (new tab, new window) keep the link's own behaviour. */
  select: (index: number, event: ReactMouseEvent<HTMLAnchorElement>) => void;
};

const PHONE = "(max-width: 1023.98px)";
const REDUCED = "(prefers-reduced-motion: reduce)";
/** How long a View Transition may wait for the new section before the frozen frame is released and the CSS slide-in takes over. */
const ARRIVAL_TIMEOUT_MS = 1200;
const matches = (query: string) => typeof window !== "undefined" && window.matchMedia?.(query).matches === true;
const pathOf = (href: string) => href.split(/[?#]/)[0];
type ViewTransitionDocument = Document & { startViewTransition?: (update: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void>; skipTransition: () => void } };

export function useSectionSwipe(tab: PhoneTab | null, pathname: string): SectionSwipe {
  const router = useRouter();
  const surfaceRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const indicatorRef = useRef<HTMLLIElement | null>(null);
  const sections = tab?.sections ?? [];
  const enabled = sections.length >= 2;
  const index = sections.findIndex((section) => section.active);
  const key = `${tab?.id ?? ""}:${sections.map((section) => section.href).join("|")}`;
  // The latest values for the native listeners, which are bound once per surface.
  const live = useRef({ sections, index, enabled });
  useLayoutEffect(() => { live.current = { sections, index, enabled }; });
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Set<number>());
  const pending = useRef<Pending | null>(null);
  const fallback = useRef<{ path: string; direction: 1 | -1 } | null>(null);
  const transitioning = useRef(false);
  const placed = useRef<string | null>(null);
  const suppressClickUntil = useRef(0);
  // The surface is state so the listeners bind when main mounts; the row and highlight are only read in handlers and effects.
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const setList = useCallback((node: HTMLUListElement | null) => { listRef.current = node; }, []);
  const setIndicator = useCallback((node: HTMLLIElement | null) => { indicatorRef.current = node; }, []);

  /** Pill rects within the row's scrollable content: read once per drag or page change, never inside the move loop. */
  const measure = useCallback((): Pill[] => {
    const list = listRef.current;
    if (!list) return [];
    const origin = list.getBoundingClientRect().left - list.scrollLeft;
    return Array.from(list.querySelectorAll<HTMLElement>("[data-section-pill]")).map((pill) => {
      const rect = pill.getBoundingClientRect();
      return { left: rect.left - origin, width: rect.width };
    });
  }, []);

  const placeIndicator = useCallback((pills: Pill[], at: number, animate: boolean) => {
    const indicator = indicatorRef.current, list = listRef.current, pill = pills[at];
    if (!indicator || !list || !pill) return;
    indicator.style.transition = animate ? `transform ${COMMIT_MAX_MS}ms ${IOS_EASE}, width ${COMMIT_MAX_MS}ms ${IOS_EASE}` : "none";
    indicator.style.width = `${pill.width}px`;
    indicator.style.transform = `translate3d(${pill.left}px, 0, 0)`;
    list.dataset.indicator = "ready";
    const target = scrollToReveal({ left: pill.left, width: pill.width, scrollLeft: list.scrollLeft, viewport: list.clientWidth, max: list.scrollWidth - list.clientWidth });
    if (target !== list.scrollLeft) list.scrollTo({ left: target, behavior: animate ? "smooth" : "instant" });
  }, []);

  const resetSurface = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface) return;
    surface.style.transition = ""; surface.style.transform = ""; surface.style.willChange = ""; surface.style.opacity = "";
  }, []);

  // The highlight sits on the open section's pill; it slides there after a tap or a swipe, and jumps when the tab itself changed.
  useLayoutEffect(() => {
    if (!enabled || index < 0) {
      // A tab with one section (Store) reuses the same row: drop the highlight left from the previous tab, so the open pill draws its own fill.
      placed.current = null;
      const list = listRef.current, indicator = indicatorRef.current;
      if (list) delete list.dataset.indicator;
      if (indicator) { indicator.style.transition = "none"; indicator.style.width = ""; indicator.style.transform = ""; }
      return;
    }
    const pills = measure();
    const sameTab = placed.current !== null && placed.current.split(":")[0] === key.split(":")[0];
    placeIndicator(pills, index, sameTab && !transitioning.current && !matches(REDUCED));
    placed.current = key;
    // The page is a dependency too: the open segment names the open page, so its width can change within one section.
  }, [enabled, index, key, measure, placeIndicator, pathname]);

  // Labels load their font and the row can change width: keep the highlight on its pill.
  useEffect(() => {
    const list = listRef.current;
    if (!enabled || !list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => { if (!drag.current) placeIndicator(measure(), live.current.index, false); });
    observer.observe(list);
    return () => observer.disconnect();
  }, [enabled, key, measure, placeIndicator]);

  // The new section has rendered: finish the View Transition, or slide it in when the browser has none.
  useLayoutEffect(() => {
    const waiting = pending.current;
    if (waiting && waiting.path === pathname) { pending.current = null; waiting.resolve(); }
    const late = fallback.current;
    if (late && late.path !== pathname) {
      // Redirected, failed or overtaken by another navigation: never leave the page dimmed or shifted.
      fallback.current = null;
      resetSurface();
    } else if (late) {
      fallback.current = null;
      const surface = surfaceRef.current;
      resetSurface();
      if (surface && !matches(REDUCED) && typeof surface.animate === "function") {
        surface.animate([{ transform: `translate3d(${late.direction * 30}%, 0, 0)`, opacity: 0 }, { transform: "translate3d(0, 0, 0)", opacity: 1 }],
          { duration: COMMIT_MAX_MS - 20, easing: IOS_EASE });
      }
    }
  }, [pathname, resetSurface]);

  // The neighbouring sections load ahead, so a swipe never waits on the network.
  useEffect(() => {
    if (!enabled || index < 0) return;
    for (const neighbour of [sections[index - 1], sections[index + 1]]) if (neighbour) router.prefetch(neighbour.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` covers the section hrefs
  }, [enabled, index, key, router]);

  const navigate = useCallback((target: number, from: number, durationMs: number) => {
    const { sections: list, index: current } = live.current;
    const section = list[target];
    if (!section || target === current) return;
    const direction: 1 | -1 = target > current ? 1 : -1;
    const path = pathOf(section.href);
    const surface = surfaceRef.current;
    const reduced = matches(REDUCED);
    const doc = document as ViewTransitionDocument;
    if (typeof doc.startViewTransition !== "function") {
      // No View Transitions: keep the old page where the finger left it, then slide the new one in from the matching side on arrival.
      fallback.current = { path, direction };
      if (surface && !reduced) { surface.style.transition = `opacity 160ms ${IOS_EASE}`; surface.style.opacity = "0.4"; }
      router.push(section.href);
      return;
    }
    const root = document.documentElement;
    root.dataset.sectionSwipe = reduced ? "fade" : direction > 0 ? "next" : "prev";
    root.style.setProperty("--section-swipe-from", `${reduced ? 0 : from}px`);
    root.style.setProperty("--section-swipe-ms", `${reduced ? 150 : durationMs}ms`);
    transitioning.current = true;
    const transition = doc.startViewTransition(async () => {
      resetSurface();
      const arrived = new Promise<boolean>((resolve) => { pending.current = { path, resolve: () => resolve(true) }; });
      router.push(section.href);
      const ok = await Promise.race([arrived, new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), ARRIVAL_TIMEOUT_MS))]);
      if (!ok) {
        // Slow network: release the frozen frame now and let the CSS slide-in run when the section arrives.
        pending.current = null;
        fallback.current = { path, direction };
        transition.skipTransition();
      }
    });
    const done = () => {
      transitioning.current = false;
      if (root.dataset.sectionSwipe) delete root.dataset.sectionSwipe;
      root.style.removeProperty("--section-swipe-from"); root.style.removeProperty("--section-swipe-ms");
    };
    transition.ready.catch(() => undefined);
    transition.updateCallbackDone.catch(() => undefined);
    transition.finished.then(done, done);
  }, [resetSurface, router]);

  const springBack = useCallback((state: Drag) => {
    const surface = surfaceRef.current, list = listRef.current;
    if (surface) {
      surface.style.transition = `transform ${SPRING_BACK_MS}ms ${IOS_EASE}`;
      surface.style.transform = "translate3d(0, 0, 0)";
      const clear = () => { if (!drag.current) resetSurface(); };
      surface.addEventListener("transitionend", clear, { once: true });
      window.setTimeout(clear, SPRING_BACK_MS + 60);
    }
    placeIndicator(state.pills, state.index, true);
    if (list && list.scrollLeft !== state.scroll0) list.scrollTo({ left: state.scroll0, behavior: "smooth" });
  }, [placeIndicator, resetSurface]);

  useEffect(() => {
    surfaceRef.current = surface;
    if (!enabled || !surface) return;
    const held = pointers.current;

    const frame = () => {
      const state = drag.current;
      if (!state) return;
      state.frame = 0;
      const offset = dragOffset(state.dx, state.index, state.count);
      if (!state.reduced) surface.style.transform = `translate3d(${offset}px, 0, 0)`;
      const direction = directionOf(state.dx);
      const neighbour = hasNeighbour(state.index, state.count, direction) ? state.index + direction : null;
      const progress = neighbour === null ? 0 : dragProgress(offset, state.width);
      const from = state.pills[state.index], to = neighbour === null ? from : state.pills[neighbour];
      const indicator = indicatorRef.current, list = listRef.current;
      if (indicator && from && to) {
        const width = lerp(from.width, to.width, progress);
        indicator.style.transform = `translate3d(${lerp(from.left, to.left, progress)}px, 0, 0) scaleX(${width / from.width})`;
      }
      if (list && neighbour !== null) {
        const reveal = state.reveal.get(neighbour);
        if (reveal !== undefined && reveal !== state.scroll0) list.scrollLeft = lerp(state.scroll0, reveal, progress);
      }
    };

    const end = (commit: boolean) => {
      const state = drag.current;
      drag.current = null;
      if (!state) return;
      if (state.frame) cancelAnimationFrame(state.frame);
      if (state.axis !== "horizontal") return;
      suppressClickUntil.current = performance.now() + 400;
      const offset = dragOffset(state.dx, state.index, state.count);
      const release = commit ? decideRelease({ dx: offset, velocity: releaseVelocity(state.samples), width: state.width, index: state.index, count: state.count }) : { commit: false as const };
      if (release.commit) navigate(state.index + release.direction, state.reduced ? 0 : offset, release.durationMs);
      else springBack(state);
    };

    const down = (event: PointerEvent) => {
      if (event.pointerType === "mouse") return;
      pointers.current.add(event.pointerId);
      // A second finger is a pinch or a scroll, never a section swipe.
      if (pointers.current.size > 1) { end(false); return; }
      const { sections: list, index: current, enabled: on } = live.current;
      if (!on || current < 0 || transitioning.current || !matches(PHONE)) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim()) return;
      const reason = blockReason({
        target: event.target instanceof Element ? (event.target as unknown as SwipeNode) : null, surface: surface as unknown as SwipeNode,
        x: event.clientX, viewportWidth: window.innerWidth, overflowX: (node) => getComputedStyle(node as unknown as Element).overflowX,
      });
      if (reason) return;
      drag.current = {
        id: event.pointerId, x0: event.clientX, y0: event.clientY, axis: "pending", dx: 0, samples: [{ t: event.timeStamp, x: event.clientX }],
        width: 0, index: current, count: list.length, pills: [], scroll0: 0, reveal: new Map(), reduced: matches(REDUCED), frame: 0,
      };
    };

    const move = (event: PointerEvent) => {
      const state = drag.current;
      if (!state || event.pointerId !== state.id) return;
      const dx = event.clientX - state.x0, dy = event.clientY - state.y0;
      if (state.axis === "pending") {
        const axis = lockAxis(dx, dy);
        if (axis === "pending") return;
        if (axis === "vertical") { drag.current = null; return; }
        // Locked sideways: measure once, then only transforms until release.
        state.axis = "horizontal";
        state.width = surface.clientWidth;
        state.pills = measure();
        const list = listRef.current;
        state.scroll0 = list?.scrollLeft ?? 0;
        if (list) for (const neighbour of [state.index - 1, state.index + 1]) {
          const pill = state.pills[neighbour];
          if (pill) state.reveal.set(neighbour, scrollToReveal({ left: pill.left, width: pill.width, scrollLeft: state.scroll0, viewport: list.clientWidth, max: list.scrollWidth - list.clientWidth }));
        }
        const indicator = indicatorRef.current;
        if (indicator) { indicator.style.transition = "none"; indicator.style.willChange = "transform"; }
        surface.style.transition = "none";
        if (!state.reduced) surface.style.willChange = "transform";
        try { surface.setPointerCapture(state.id); } catch { /* the pointer already ended */ }
      }
      state.dx = dx;
      state.samples.push({ t: event.timeStamp, x: event.clientX });
      if (state.samples.length > 12) state.samples.shift();
      if (!state.frame) state.frame = requestAnimationFrame(frame);
    };

    const up = (event: PointerEvent) => {
      pointers.current.delete(event.pointerId);
      const state = drag.current;
      if (!state || event.pointerId !== state.id) return;
      state.samples.push({ t: event.timeStamp, x: event.clientX });
      end(event.type === "pointerup");
      const indicator = indicatorRef.current;
      if (indicator) indicator.style.willChange = "";
    };

    const click = (event: MouseEvent) => {
      if (performance.now() < suppressClickUntil.current) { event.preventDefault(); event.stopPropagation(); }
    };

    const passive = { passive: true } as const;
    surface.addEventListener("pointerdown", down, passive);
    surface.addEventListener("pointermove", move, passive);
    surface.addEventListener("pointerup", up, passive);
    surface.addEventListener("pointercancel", up, passive);
    surface.addEventListener("click", click, true);
    return () => {
      surface.removeEventListener("pointerdown", down);
      surface.removeEventListener("pointermove", move);
      surface.removeEventListener("pointerup", up);
      surface.removeEventListener("pointercancel", up);
      surface.removeEventListener("click", click, true);
      const state = drag.current;
      if (state?.frame) cancelAnimationFrame(state.frame);
      drag.current = null;
      held.clear();
      resetSurface();
    };
  }, [enabled, surface, measure, navigate, resetSurface, springBack]);

  const select = useCallback((target: number, event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (target === live.current.index || transitioning.current) return;
    event.preventDefault();
    navigate(target, 0, COMMIT_MAX_MS);
  }, [navigate]);

  return { enabled, attachSurface: setSurface, attachList: setList, attachIndicator: setIndicator, select };
}
