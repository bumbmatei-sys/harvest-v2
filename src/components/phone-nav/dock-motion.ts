"use client";
import { useLayoutEffect, type RefObject } from "react";

/**
 * One phone dock seems to stay while the bar changes (founder, 24 Dec 2026). Every screen mounts its own dock, so the one going away leaves its
 * width and icons here and the one arriving starts from them: the pill eases to its new width, the old icons fade and shrink, the new ones come in one
 * after the other. About 300ms, no bounce; taps land at once, on the new icons. With reduced motion it only crossfades.
 */
let last: { kind: string; width: number; tabs: HTMLElement; at: number } | null = null;
const ease = "cubic-bezier(0.22, 1, 0.36, 1)";

export function useDockMotion(kind: "app" | "community", panel: RefObject<HTMLElement | null>, tabs: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const pill = panel.current, row = tabs.current;
    if (!pill || !row || !pill.offsetWidth) return;
    const from = last && last.kind !== kind && performance.now() - last.at < 2000 ? last : null;
    let ghost: HTMLElement | null = null;
    if (from) {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      ghost = from.tabs;
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      Object.assign(ghost.style, { position: "absolute", bottom: "0", left: "0", width: `${from.width - 2}px`, pointerEvents: "none" });
      pill.appendChild(ghost);
      const gone = ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: still ? "none" : "scale(0.9)" }], { duration: still ? 200 : 150, easing: ease, fill: "forwards" });
      gone.onfinish = () => ghost?.remove();
      const icons = [...row.children].filter((child) => !child.hasAttribute("data-glass-selection"));
      if (still) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "linear" });
      else {
        icons.forEach((icon, index) => icon.animate([{ opacity: 0, transform: "scale(0.8)" }, { opacity: 1, transform: "none" }], { duration: 180, delay: 60 + index * 15, easing: ease, fill: "backwards" }));
        const to = pill.offsetWidth;
        if (Math.abs(to - from.width) > 1) pill.animate([{ flex: "0 0 auto", width: `${from.width}px` }, { flex: "0 0 auto", width: `${to}px` }], { duration: 300, easing: ease });
      }
    }
    return () => {
      ghost?.remove();
      const copy = row.cloneNode(true) as HTMLElement;
      // Only its look is kept: no hooks for tests or styles to find twice.
      copy.querySelectorAll("[data-glass-selection]").forEach((node) => node.remove());
      for (const node of [copy, ...copy.querySelectorAll("*")]) for (const name of ["data-phone-tab", "data-community-tab", "data-phone-tabs", "data-dock-chosen", "data-app-tools", "id", "href", "aria-label", "aria-current"]) node.removeAttribute(name);
      last = { kind, width: pill.offsetWidth || last?.width || 0, tabs: copy, at: performance.now() };
    };
  }, [kind, panel, tabs]);
}
