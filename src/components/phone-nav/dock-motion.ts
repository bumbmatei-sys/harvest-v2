"use client";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * One phone dock seems to stay while the bar changes (founder, 24 Dec 2026). Every screen mounts its own dock, so the one going away leaves its
 * width, icons and round button here and the one arriving starts from them: the pill eases to its new width, the old icons fade out while the new ones
 * fade in (the bar is never empty), and the round button shrinks into the pill's edge or grows out of it. Taps land at once, on the new icons. With
 * reduced motion it only crossfades.
 */
type Bar = { kind: string; width: number; tabs: HTMLElement; at: number };
type Plus = { copy: HTMLElement; rect: DOMRect; at: number };
let lastBar: Bar | null = null, lastPlus: Plus | null = null;
const ease = "cubic-bezier(0.22, 1, 0.36, 1)", time = 300, fade = 240, recent = 2000;
const tucked = "translateX(-28px) scale(0.3)";

/** Only the look is kept: no hooks for tests, styles or screen readers to find twice. */
function lookOf(node: HTMLElement) {
  const copy = node.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[data-glass-selection]").forEach((child) => child.remove());
  // The blue mark is the arriving bar's alone, so there is one, gliding.
  copy.querySelectorAll<HTMLElement>("[data-dock-chosen], [aria-current]").forEach((item) => { item.style.background = "none"; item.style.boxShadow = "none"; });
  for (const item of [copy, ...copy.querySelectorAll("*")]) for (const name of ["data-phone-tab", "data-community-tab", "data-phone-tabs", "data-dock-chosen", "data-app-tools", "data-phone-create", "data-dock-create", "data-scroll-chrome", "data-chat-new", "data-dm-new", "data-forum-compose", "id", "href", "aria-label", "aria-current"]) item.removeAttribute(name);
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  return copy;
}

/** A round create button going away says where it was. */
export function rememberPlus(node: HTMLElement | null) {
  const rect = node?.getBoundingClientRect();
  if (node && rect?.width) lastPlus = { copy: lookOf(node), rect, at: performance.now() };
}

export function useDockMotion(kind: "app" | "community", panel: RefObject<HTMLElement | null>, tabs: RefObject<HTMLElement | null>) {
  // What this dock arrived from, read once: a second run of the effect (strict mode) must not find itself.
  const arrived = useRef<{ bar: Bar | null; plus: Plus | null }>(null);
  useLayoutEffect(() => {
    const pill = panel.current, row = tabs.current;
    if (!pill || !row || !pill.offsetWidth) return;
    if (!arrived.current) {
      const now = performance.now(), bar = lastBar && lastBar.kind !== kind && now - lastBar.at < recent ? lastBar : null;
      arrived.current = { bar, plus: bar && lastPlus && now - lastPlus.at < recent ? lastPlus : null };
    }
    const { bar, plus } = arrived.current, ghosts: HTMLElement[] = [];
    if (bar) {
      const still = prefersReducedMotion(), out = fade;
      const leave = (node: HTMLElement, to: Keyframe) => {
        ghosts.push(node);
        node.animate([{ opacity: 1, transform: "none" }, to], { duration: out, easing: "linear", fill: "forwards" }).onfinish = () => node.remove();
      };
      Object.assign(bar.tabs.style, { position: "absolute", bottom: "0", left: "0", width: `${bar.width - 2}px`, pointerEvents: "none" });
      pill.appendChild(bar.tabs);
      leave(bar.tabs, { opacity: 0, transform: still ? "none" : "scale(0.92)" });
      [...row.children].filter((child) => child !== bar.tabs && !child.hasAttribute("data-glass-selection"))
        .forEach((icon, index) => icon.animate([{ opacity: 0, transform: still ? "none" : "scale(0.85)" }, { opacity: 1, transform: "none" }], { duration: fade, delay: still ? 0 : index * 12, easing: "linear", fill: "backwards" }));
      // The margin takes up the difference, so the pill eases while everything beside it stays where it is.
      const change = pill.offsetWidth - bar.width;
      if (!still && Math.abs(change) > 1) pill.animate([{ marginRight: `${change}px` }, { marginRight: "0px" }], { duration: time, easing: ease });
      const button = kind === "app" ? pill.parentElement?.querySelector<HTMLElement>("[data-phone-create]") : document.querySelector<HTMLElement>("[data-dock-create]");
      if (plus && !button) {
        Object.assign(plus.copy.style, { position: "fixed", left: `${plus.rect.left}px`, top: `${plus.rect.top}px`, width: `${plus.rect.width}px`, height: `${plus.rect.height}px`, right: "auto", bottom: "auto", margin: "0", zIndex: "41", pointerEvents: "none" });
        document.body.appendChild(plus.copy);
        leave(plus.copy, { opacity: 0, transform: still ? "none" : tucked });
      } else if (!plus && button) button.animate([{ opacity: 0, transform: still ? "none" : tucked }, { opacity: 1, transform: "none" }], { duration: time, easing: ease });
    }
    return () => {
      for (const ghost of ghosts) ghost.remove();
      if (kind === "app") rememberPlus(pill.parentElement?.querySelector<HTMLElement>("[data-phone-create]") ?? null);
      lastBar = { kind, width: pill.offsetWidth || lastBar?.width || 0, tabs: lookOf(row), at: performance.now() };
    };
  }, [kind, panel, tabs]);
}
