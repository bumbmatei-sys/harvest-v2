"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import type { PhoneTab } from "@/lib/navigation";
import {
  COMMIT_MAX_MS, IOS_EASE, SPRING_BACK_MS, blockReason, decideRelease, directionOf, dragOffset, dragProgress, hasNeighbour, lerp, lockAxis,
  releaseVelocity, scrollToReveal, type Axis, type Sample, type SwipeNode,
} from "@/lib/section-swipe";
import type { SectionPlaceholderHandle } from "./section-placeholder";

/**
 * Phone section swipe (interaction only, on the approved tabs7 section pills of PR 375's phone menu): the main content follows the finger
 * sideways, the pill highlight slides with it, and a release past the thresholds in src/lib/section-swipe.ts opens the neighbouring section.
 * The release never waits for the server (Phase 8 Step 3): the page carries on from where the finger left it at the finger's speed while the
 * section placeholder (the shared list skeleton) slides in from the same side, and the new section replaces the placeholder once it has rendered
 * and the slide has ended. Transform and opacity only, through the Web Animations API, so a render during the slide does not stop it. Every
 * frame writes through refs; React state never changes while a finger is down or a slide runs. Phones only (below lg), and only while the open
 * tab has two or more sections.
 */
type Pill = { left: number; width: number };
type Drag = {
  id: number; x0: number; y0: number; axis: Axis; dx: number; samples: Sample[]; width: number; index: number; count: number;
  pills: Pill[]; scroll0: number; reveal: Map<number, number>; reduced: boolean; frame: number;
};
/** One section change in flight: the slide and the new section's arrival, in either order, before the new section is shown. */
type Change = { path: string; href: string; slid: boolean; arrived: boolean; animations: Animation[]; timer: number; superseded: string[] };
export type SectionSwipe = {
  enabled: boolean;
  /** Callback refs for the swipe surface (main), the pill row and the sliding highlight. */
  attachSurface: (node: HTMLElement | null) => void;
  attachList: (node: HTMLUListElement | null) => void;
  attachIndicator: (node: HTMLLIElement | null) => void;
  /** The placeholder shown while a section loads (section-placeholder.tsx): the hook shows, places and animates it. */
  attachPlaceholder: (handle: SectionPlaceholderHandle | null) => void;
  /** A pill tap: the same directional slide as a swipe. Modified clicks (new tab, new window) keep the link's own behaviour. */
  select: (index: number, event: ReactMouseEvent<HTMLAnchorElement>) => void;
};

const PHONE = "(max-width: 1023.98px)";
const REDUCED = REDUCED_MOTION_QUERY;
/** The cross-fade from the placeholder to the new section, and the whole change under reduced motion (opacity only). */
const REVEAL_MS = 150;
/**
 * A section that has not rendered by then (a stalled request) gives the old section back instead of leaving the placeholder up. Long enough
 * for a slow staging section change (up to 2.4 s measured on 13 Dec) with room to spare; losing the connection gives it back at once.
 */
const GIVE_UP_MS = 8_000;
const matches = (query: string) => typeof window !== "undefined" && window.matchMedia?.(query).matches === true;
const pathOf = (href: string) => href.split(/[?#]/)[0];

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
  const placeholderRef = useRef<SectionPlaceholderHandle | null>(null);
  const placeholderShown = useRef(false);
  const change = useRef<Change | null>(null);
  /** Bumped by every change, so a fade-out that belongs to an earlier change never hides a newer placeholder. */
  const generation = useRef(0);
  /** The placeholder's fade-out after a change. It holds its end state (transparent) until the next change cancels it, so the placeholder never
   * flashes back between the fade and React hiding it. */
  const fading = useRef<Animation | null>(null);
  /** After a tap gave the open section back mid-change: the sections whose requests may still land, and the open section to return to. */
  const cancelled = useRef<{ paths: string[]; href: string; until: number } | null>(null);
  const transitioning = useRef(false);
  const placed = useRef<string | null>(null);
  const suppressClickUntil = useRef(0);
  // The surface is state so the listeners bind when main mounts; the row and highlight are only read in handlers and effects.
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const setList = useCallback((node: HTMLUListElement | null) => { listRef.current = node; }, []);
  const setIndicator = useCallback((node: HTMLLIElement | null) => { indicatorRef.current = node; }, []);
  const setPlaceholder = useCallback((handle: SectionPlaceholderHandle | null) => { placeholderRef.current = handle; }, []);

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
    // During a change the highlight stays on the pill being opened, even when a section a tap replaced renders first.
    const pending = change.current;
    if (pending && pending.superseded.includes(pathname)) return;
    const pills = measure();
    const sameTab = placed.current !== null && placed.current.split(":")[0] === key.split(":")[0];
    // Within a tab the highlight glides; when a change already sent it to this pill, the same target leaves its running glide alone.
    placeIndicator(pills, index, sameTab && !matches(REDUCED));
    placed.current = key;
  }, [enabled, index, key, measure, placeIndicator, pathname]);

  // Labels load their font and the row can change width: keep the highlight on its pill.
  useEffect(() => {
    const list = listRef.current;
    if (!enabled || !list || typeof ResizeObserver === "undefined") return;
    // Not during a change either: the highlight already sits on the pill being opened.
    const observer = new ResizeObserver(() => { if (!drag.current && !change.current) placeIndicator(measure(), live.current.index, false); });
    observer.observe(list);
    return () => observer.disconnect();
  }, [enabled, key, measure, placeIndicator]);

  /** Ends a change: the new section replaces the placeholder (a short cross-fade when `reveal`), or the old one comes back at rest. */
  const finish = useCallback((reveal: boolean) => {
    const state = change.current;
    change.current = null;
    transitioning.current = false;
    if (state) { window.clearTimeout(state.timer); for (const animation of state.animations) animation.cancel(); }
    const surface = surfaceRef.current, placeholder = placeholderRef.current, node = placeholder?.element;
    resetSurface();
    // scrollIntoView during the slide may have scrolled the clipped shell sideways; it must always sit at rest.
    const inset = surface?.parentElement;
    if (inset && inset.scrollLeft !== 0) inset.scrollTo({ left: 0, behavior: "instant" });
    // Not arrived (given up, offline, redirected or overtaken): the highlight glides back to the pill of the section on screen.
    if (!reveal) placeIndicator(measure(), live.current.index, !matches(REDUCED));
    if (!placeholder || !placeholderShown.current) return;
    const token = generation.current;
    const hide = () => {
      if (generation.current !== token || change.current) return;
      placeholderShown.current = false;
      placeholder.hide();
    };
    if (!reveal || !surface || !node || typeof node.animate !== "function") { hide(); return; }
    surface.animate([{ opacity: 0 }, { opacity: 1 }], { duration: REVEAL_MS, easing: "ease-out" });
    const fade = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: "ease-out", fill: "forwards" });
    fading.current = fade;
    // Once the placeholder is hidden its finished fade is released too: a finished animation that keeps its fill is still listed by document.getAnimations(), so a page that
    // waits for "no animations" (a colour check) would wait for ever.
    fade.finished.then(() => { hide(); if (!placeholderShown.current) fade.cancel(); }, () => undefined);
  }, [measure, placeIndicator, resetSurface]);

  // The new section has rendered (before paint): show it once the slide has ended. Any other address (a redirect, the dock, the back button)
  // ends the change at once, so the page is never left hidden or shifted.
  useLayoutEffect(() => {
    // A section the person tapped away from (back to the open one) landed anyway: return to the open section.
    const dropped = cancelled.current;
    if (dropped && !change.current) {
      if (performance.now() > dropped.until) cancelled.current = null;
      else if (dropped.paths.includes(pathname)) { router.replace(dropped.href, { scroll: false }); return; }
      else if (pathname !== pathOf(dropped.href)) cancelled.current = null;
    }
    const state = change.current;
    if (!state) return;
    // A section that a pill tap replaced can render first. Under Next 16 a prefetched section commits its address at once and only waits for its
    // data, while the tapped one (not prefetched) is still being fetched; when the replaced one's data comes back first it commits, and in CI
    // the tapped one then never followed. Keep the placeholder up and ask for the tapped section again, now that nothing else is in flight.
    if (state.path !== pathname && state.superseded.includes(pathname)) { router.replace(state.href); return; }
    if (state.path !== pathname) { finish(false); return; }
    const surface = surfaceRef.current, inset = surface?.parentElement;
    const arrive = () => {
      state.arrived = true;
      // A new section opens at its top, wherever the old one was scrolled to. The router may have scrolled the new page into view while it sat
      // off to the side, which also scrolls the clipped shell sideways: put it back before this frame paints.
      surface?.scrollTo({ top: 0, behavior: "instant" });
      if (inset && inset.scrollLeft !== 0) inset.scrollTo({ left: 0, behavior: "instant" });
      if (state.slid) finish(true);
    };
    // The ministry's loading skeleton (U01-07) commits the new address before the section's data is in. The swipe already shows its own placeholder for that
    // wait, so it keeps doing so: the section has arrived when the skeleton is gone, as it had when the address only committed with the data.
    if (surface?.querySelector("[data-route-skeleton]")) {
      const observer = new MutationObserver(() => {
        if (change.current !== state) { observer.disconnect(); return; }
        if (!surface.querySelector("[data-route-skeleton]")) { observer.disconnect(); arrive(); }
      });
      observer.observe(surface, { childList: true, subtree: true });
      return;
    }
    arrive();
  }, [pathname, finish, router]);

  // The neighbouring sections load ahead, so a swipe never waits on the network. Phones only: the desktop layout has no section swipe, and each
  // request there could start a fresh server copy for nothing.
  useEffect(() => {
    if (!enabled || index < 0 || !matches(PHONE)) return;
    for (const neighbour of [sections[index - 1], sections[index + 1]]) if (neighbour) router.prefetch(neighbour.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` covers the section hrefs
  }, [enabled, index, key, router]);

  const navigate = useCallback((target: number, from: number, durationMs: number) => {
    const { sections: list, index: current } = live.current;
    const section = list[target];
    if (!section || target === current) return;
    const direction: 1 | -1 = target > current ? 1 : -1;
    const surface = surfaceRef.current, handle = placeholderRef.current, placeholder = handle?.element;
    const reduced = matches(REDUCED);
    // The highlight leaves for the new pill with the content, not when the server answers.
    placeIndicator(measure(), target, !reduced);
    if (!surface || !handle || !placeholder || typeof surface.animate !== "function") {
      resetSurface();
      router.push(section.href);
      return;
    }
    generation.current += 1;
    fading.current?.cancel(); fading.current = null;
    transitioning.current = true;
    const width = surface.clientWidth;
    handle.show();
    placeholderShown.current = true;
    placeholder.style.setProperty("top", `${surface.offsetTop}px`);
    // The first keyframe holds the page where the finger left it, so clearing the drag's inline transform shows no jump.
    const timing: KeyframeAnimationOptions = { duration: reduced ? REVEAL_MS : durationMs, easing: reduced ? "linear" : IOS_EASE, fill: "both" };
    const out = reduced
      ? surface.animate([{ opacity: 1 }, { opacity: 0 }], timing)
      : surface.animate([{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${-direction * width}px, 0, 0)` }], timing);
    const into = reduced
      ? placeholder.animate([{ opacity: 0 }, { opacity: 1 }], timing)
      : placeholder.animate([{ transform: `translate3d(${direction * width + from}px, 0, 0)` }, { transform: "translate3d(0, 0, 0)" }], timing);
    resetSurface();
    const state: Change = { path: pathOf(section.href), href: section.href, slid: false, arrived: false, animations: [out, into], timer: 0, superseded: [] };
    state.timer = window.setTimeout(() => { if (change.current === state) finish(false); }, GIVE_UP_MS);
    change.current = state;
    into.finished.then(() => {
      if (change.current !== state) return;
      state.slid = true;
      if (state.arrived) finish(true);
    }, () => undefined);
    router.push(section.href);
  }, [finish, measure, placeIndicator, resetSurface, router]);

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

  /**
   * A pill tap while a section is still loading: the placeholder stays where it is, and the highlight and the request move to the tapped pill.
   * If the section it replaced renders first, the arrival effect asks for the tapped one again. Tapping the section still on screen gives it back
   * at once.
   */
  const retarget = useCallback((target: number) => {
    const state = change.current;
    const { sections: list, index: current } = live.current;
    const section = list[target];
    if (!state || !section) return;
    const path = pathOf(section.href);
    if (path === state.path) return;
    if (target === current) {
      // The section on screen (the change has not arrived, or the open section would be its own path): show it again at once, ask for it so the
      // request in flight is replaced, and if that request still lands, come back here (the layout effect above).
      cancelled.current = { paths: [state.path, ...state.superseded], href: section.href, until: performance.now() + GIVE_UP_MS };
      router.push(section.href, { scroll: false });
      finish(false);
      return;
    }
    placeIndicator(measure(), target, !matches(REDUCED));
    state.superseded.push(state.path);
    state.path = path;
    state.href = section.href;
    state.arrived = false;
    window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => { if (change.current === state) finish(false); }, GIVE_UP_MS);
    router.push(section.href);
  }, [finish, measure, placeIndicator, router]);

  const select = useCallback((target: number, event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (change.current) { event.preventDefault(); retarget(target); return; }
    if (target === live.current.index || transitioning.current) return;
    event.preventDefault();
    navigate(target, 0, COMMIT_MAX_MS);
  }, [navigate, retarget]);

  // Any later click or a Back/Forward step is a choice of its own, so a dropped section the person opens deliberately is left alone.
  useEffect(() => {
    const chosen = () => { cancelled.current = null; };
    window.addEventListener("click", chosen, true);
    window.addEventListener("popstate", chosen);
    return () => { window.removeEventListener("click", chosen, true); window.removeEventListener("popstate", chosen); };
  }, []);

  // Losing the connection mid-change: the slide ends and the old section shows at once instead of the placeholder. The router's request then
  // fails and the router falls back to a full page load, which shows the offline page as it did before this change.
  useEffect(() => {
    const offline = () => { if (change.current) finish(false); };
    window.addEventListener("offline", offline);
    return () => window.removeEventListener("offline", offline);
  }, [finish]);

  // Leaving the shell (or the tab losing its sections) mid-change: nothing stays hidden, and no timer outlives the hook.
  useEffect(() => {
    const changes = change;
    return () => { const state = changes.current; if (state) window.clearTimeout(state.timer); };
  }, []);

  return { enabled, attachSurface: setSurface, attachList: setList, attachIndicator: setIndicator, attachPlaceholder: setPlaceholder, select };
}
