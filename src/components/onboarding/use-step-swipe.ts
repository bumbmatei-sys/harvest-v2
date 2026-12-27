"use client";
import { useCallback, useLayoutEffect, useRef } from "react";
import { animate } from "motion/mini";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * Onboarding's screens move with a finger: the same touch handling as the bottom sheets (ui/sheet-swipe), sideways. The screen follows the finger and
 * goes forward or back past a quarter of its width (or on a flick), else springs back. Touch only; Next and the arrows stay as they are.
 */

/** Where a sideways drag already means something else. */
const ownsDrag = "input,textarea,select,[contenteditable=true],[role=slider],[data-no-swipe]";
/** The strip the phone's own back gesture starts in. */
const edge = 24;

const scrollsSideways = (from: Element, root: Element) => {
  for (let node: Element | null = from; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
};

/** The screen's own buttons, marked: a swipe presses them, so it saves and moves exactly as they do, and cannot do what they cannot. */
const button = (root: Element, mark: "back" | "next") => [...root.querySelectorAll<HTMLButtonElement>(`[data-swipe-${mark}]`)].find((node) => node.getClientRects().length > 0);
/** What a forward swipe shows when Next cannot work yet: the field that is wrong or empty, else the first choice. */
const showMissing = (root: Element) => {
  const fields = [...root.querySelectorAll<HTMLInputElement>('input:not([type="file"]):not([type="hidden"])')];
  (fields.find((field) => field.getAttribute("aria-invalid") === "true" || !field.value.trim()) ?? fields.at(-1) ?? root.querySelector<HTMLElement>('[role="radio"]'))?.focus();
};

export function useStepSwipe(screen: string) {
  const node = useRef<HTMLElement | null>(null), cleanup = useRef<(() => void) | null>(null);
  /** Set by a swipe that moved on: the side the next screen comes in from. */
  const enter = useRef(0);
  const slide = useCallback((element: HTMLElement, from: number, to: number) => {
    element.style.transform = to ? `translateX(${to}px)` : "";
    if (from === to || prefersReducedMotion()) return Promise.resolve();
    return animate(element, { transform: [`translateX(${from}px)`, `translateX(${to}px)`] }, { duration: 0.22, ease: [0.22, 1, 0.36, 1] }).finished.then(() => { element.style.transform = ""; });
  }, []);

  const ref = useCallback((element: HTMLElement | null) => {
    cleanup.current?.(); cleanup.current = null; node.current = element;
    if (!element) return;
    let start: { x: number; y: number; from: Element } | null = null, dragging = false, offset = 0, busyUntil = 0, last = { x: 0, at: 0 }, speed = 0;
    // In a right-to-left language the screen after this one lies to the left.
    const onward = () => (getComputedStyle(element).direction === "rtl" ? 1 : -1);
    // A second swipe waits for the screen to arrive. A time, not the animation's end: one replaced by the next screen's never reports an end.
    const settle = () => { const from = offset; offset = 0; busyUntil = performance.now() + 250; void slide(element, from, 0).catch(() => undefined); };
    const touchStart = (event: TouchEvent) => {
      if (dragging) settle();
      start = null; dragging = false;
      const from = event.target;
      if (performance.now() < busyUntil || event.touches.length !== 1 || !(from instanceof Element) || (window.visualViewport?.scale ?? 1) > 1.01) return;
      const touch = event.touches[0];
      if (touch.clientX < edge || touch.clientX > window.innerWidth - edge || from.closest(ownsDrag) || scrollsSideways(from, element)) return;
      start = { x: touch.clientX, y: touch.clientY, from };
      last = { x: touch.clientX, at: event.timeStamp }; speed = 0;
    };
    const touchMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0], dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // Up or down, or a text selection being made: not ours.
        if (Math.abs(dx) < Math.abs(dy) * 1.5 || !window.getSelection()?.isCollapsed || !event.cancelable) { start = null; return; }
        dragging = true;
      }
      if (event.cancelable) event.preventDefault();
      if (event.timeStamp > last.at) speed = (touch.clientX - last.x) / (event.timeStamp - last.at);
      last = { x: touch.clientX, at: event.timeStamp };
      const way = button(element, Math.sign(dx) === onward() ? "next" : "back");
      // Where there is nothing to go to, the screen gives only a little.
      offset = way ? dx : dx / 4;
      element.style.transform = `translateX(${offset}px)`;
    };
    const touchEnd = (event: TouchEvent) => {
      if (!start || !dragging) { start = null; return; }
      const moved = last.x - start.x, side = Math.sign(moved);
      start = null; dragging = false;
      const flicked = speed * side > 0.4 && Math.abs(moved) > 40 && event.timeStamp - last.at < 100;
      const meant = event.type === "touchend" && (Math.abs(moved) > element.offsetWidth * 0.25 || flicked);
      const forward = side === onward(), target = meant ? button(element, forward ? "next" : "back") : undefined;
      if (target && !target.disabled) { enter.current = -side; target.click(); }
      else if (meant && forward && target) showMissing(element);
      // Still this screen (nothing to go to, or Next is still saving): back into place. A screen that changed comes in by itself.
      settle();
    };
    element.addEventListener("touchstart", touchStart, { passive: true });
    element.addEventListener("touchmove", touchMove, { passive: false });
    element.addEventListener("touchend", touchEnd);
    element.addEventListener("touchcancel", touchEnd);
    cleanup.current = () => {
      element.removeEventListener("touchstart", touchStart); element.removeEventListener("touchmove", touchMove);
      element.removeEventListener("touchend", touchEnd); element.removeEventListener("touchcancel", touchEnd);
    };
  }, [slide]);

  useLayoutEffect(() => {
    const side = enter.current, element = node.current;
    enter.current = 0;
    if (side && element) void slide(element, side * element.offsetWidth, 0).catch(() => undefined);
  }, [screen, slide]);

  return ref;
}
