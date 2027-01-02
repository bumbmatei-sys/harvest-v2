"use client";
import { useCallback, useEffect, useRef } from "react";
import { animate } from "motion/mini";
import { prefersReducedMotion } from "@/lib/motion";

/**
 * What every bottom sheet does with a finger (founder, 22 Dec 2026), written once for `ui/sheet`:
 * swipe down to close, from the grip and header always and from the content when it is scrolled to the top; the sheet follows the finger, closes by
 * distance or speed and otherwise springs back. It also remembers what was typed into the sheet's forms, so a half-filled form is not thrown away,
 * and keeps the sheet above the on-screen keyboard.
 */

/** Where a swipe always closes, however far the content is scrolled. */
const grip = "[data-sheet-grip],[data-slot=sheet-handle],[data-slot=sheet-header]";
/** Where a vertical drag already means something else. */
const ownsDrag = "textarea,[contenteditable=true],input[type=range],input[type=date],input[type=time],input[type=datetime-local],[role=slider],[role=switch],[aria-roledescription=sortable],[data-sheet-no-swipe]";
/** Forms whose values are worth asking about. A search field outside a form is not. */
const guarded = "form:not([data-no-discard]),[data-discard-guard]";

type FormField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const fieldFrom = (target: EventTarget | null): HTMLElement | null => {
  if (!(target instanceof Element)) return null;
  const field = target.closest<HTMLElement>("input,textarea,select,[contenteditable=true]");
  // A one-time code is not something the person wrote: closing over it loses nothing.
  if (!field || !field.closest(guarded) || field.matches('[autocomplete="one-time-code"]')) return null;
  return field instanceof HTMLInputElement && ["search", "hidden", "submit", "button", "reset"].includes(field.type) ? null : field;
};
const valueOf = (field: HTMLElement) => {
  if (field instanceof HTMLInputElement && (field.type === "checkbox" || field.type === "radio")) return String(field.checked);
  if (field instanceof HTMLInputElement && field.type === "file") return String(field.files?.length ?? 0);
  return "value" in field ? (field as FormField).value : field.textContent ?? "";
};

/** Pinch zoomed: a drag moves around the page, so the sheet stays put. */
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

const scrolled = (from: Element, sheet: Element) => {
  for (let node: Element | null = from; node; node = node === sheet ? null : node.parentElement) if (node.scrollTop > 0) return true;
  return false;
};

export function useSheetSwipe(enabled: boolean, onSwipeAway: () => void) {
  const away = useRef(onSwipeAway);
  useEffect(() => { away.current = onSwipeAway; });
  /** Each field typed into, with what it held before. */
  const fields = useRef(new Map<HTMLElement, string>());
  const cleanup = useRef<(() => void) | null>(null);

  const ref = useCallback((node: HTMLElement | null) => {
    cleanup.current?.(); cleanup.current = null;
    if (!node) return;
    fields.current.clear();
    const seen = fields.current;
    const note = (event: Event) => { const field = fieldFrom(event.target); if (field && !seen.has(field)) seen.set(field, valueOf(field)); };
    const reset = () => seen.clear();
    const before = ["focusin", "pointerdown", "keydown", "beforeinput"];
    before.forEach((type) => node.addEventListener(type, note, true));
    node.addEventListener("reset", reset, true);

    if (!enabled) {
      swipe.current = null;
      cleanup.current = () => {
        before.forEach((type) => node.removeEventListener(type, note, true));
        node.removeEventListener("reset", reset, true);
      };
      return;
    }

    const mobile = window.matchMedia("(max-width: 1023.98px)");
    let start: { x: number; y: number; from: Element } | null = null, dragging = false, offset = 0, last = { y: 0, at: 0 }, speed = 0;
    let active: ReturnType<typeof animate> | null = null, runId = 0;
    const stopAnimation = () => { runId += 1; active?.cancel(); active = null; };
    const settle = (to: number, done?: () => void) => {
      stopAnimation();
      const id = runId;
      const run = animate(node, { transform: [`translateY(${offset}px)`, `translateY(${to}px)`] }, { duration: prefersReducedMotion() ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] });
      active = run;
      offset = to;
      void run.finished.then(() => {
        if (id !== runId) return;
        active = null;
        node.style.transition = "";
        node.style.transform = to ? `translateY(${to}px)` : "";
        done?.();
      }, () => { /* cancelled by a newer drag or animation */ });
    };
    const touchStart = (event: TouchEvent) => {
      // A second finger during a pull: let go of it and put the sheet back.
      if (dragging) settle(0);
      start = null; dragging = false;
      const from = event.target;
      if (!mobile.matches || event.touches.length !== 1 || !(from instanceof Element) || zoomed()) return;
      const onGrip = Boolean(from.closest(grip));
      if (!onGrip && (from.closest(ownsDrag) || scrolled(from, node) || from === document.activeElement)) return;
      stopAnimation();
      const touch = event.touches[0];
      start = { x: touch.clientX, y: touch.clientY, from };
      last = { y: touch.clientY, at: event.timeStamp }; speed = 0;
    };
    const touchMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0], dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        // Up, sideways, or a text selection being made: not ours.
        if (dy <= 0 || Math.abs(dx) > dy || !window.getSelection()?.isCollapsed || !event.cancelable) { start = null; return; }
        dragging = true;
        node.style.transition = "none";
      }
      if (event.cancelable) event.preventDefault();
      if (event.timeStamp > last.at) speed = (touch.clientY - last.y) / (event.timeStamp - last.at);
      last = { y: touch.clientY, at: event.timeStamp };
      offset = Math.max(0, dy);
      node.style.transform = `translateY(${offset}px)`;
    };
    const touchEnd = (event: TouchEvent) => {
      if (!start || !dragging) { start = null; return; }
      start = null; dragging = false;
      node.style.transition = "";
      const height = node.offsetHeight, flicked = speed > 0.5 && offset > 30 && event.timeStamp - last.at < 100;
      if (event.type === "touchend" && (offset > height * 0.3 || flicked)) away.current();
      else settle(0);
    };
    /** Slides the sheet out, then asks to close it; if it stays open (refused, or a question first), it comes back. */
    const slideOut = (close: () => void) => settle(node.offsetHeight, () => {
      // A tap can close it while it slides: its own closing animation is then running, and taking that away would leave it mounted for good.
      if (node.dataset.state !== "open") return;
      node.style.animation = "none";
      close();
      requestAnimationFrame(() => requestAnimationFrame(() => { if (node.isConnected && node.dataset.state === "open") { node.style.animation = ""; settle(0); } }));
    });
    swipe.current = { slideOut, back: () => settle(0) };
    node.addEventListener("touchstart", touchStart, { passive: true });
    node.addEventListener("touchmove", touchMove, { passive: false });
    node.addEventListener("touchend", touchEnd);
    node.addEventListener("touchcancel", touchEnd);

    // iOS lays the keyboard over the page: lift the sheet and cap it to what is still visible, so its main button can be reached.
    const viewport = window.visualViewport;
    const clearViewport = () => {
      node.style.bottom = "";
      node.style.maxHeight = "";
      node.style.removeProperty("--sheet-room");
    };
    const keyboard = () => {
      if (!viewport || zoomed()) return;
      if (!mobile.matches) { clearViewport(); return; }
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop);
      node.style.bottom = covered > 80 ? `${covered}px` : "";
      node.style.maxHeight = covered > 80 ? `${Math.round(viewport.height - 8)}px` : "";
      // The height the sheet keeps while open gives way too: a minimum would beat the cap and push its top off the screen.
      if (covered > 80) node.style.setProperty("--sheet-room", node.style.maxHeight); else node.style.removeProperty("--sheet-room");
    };
    viewport?.addEventListener("resize", keyboard);
    viewport?.addEventListener("scroll", keyboard);
    mobile.addEventListener("change", keyboard);

    cleanup.current = () => {
      stopAnimation();
      node.style.transition = "";
      clearViewport();
      before.forEach((type) => node.removeEventListener(type, note, true));
      node.removeEventListener("reset", reset, true);
      node.removeEventListener("touchstart", touchStart); node.removeEventListener("touchmove", touchMove);
      node.removeEventListener("touchend", touchEnd); node.removeEventListener("touchcancel", touchEnd);
      viewport?.removeEventListener("resize", keyboard); viewport?.removeEventListener("scroll", keyboard);
      mobile.removeEventListener("change", keyboard);
    };
  }, [enabled]);
  const swipe = useRef<{ slideOut: (close: () => void) => void; back: () => void } | null>(null);
  // Only what is still on screen and still differs: a field the app cleared after sending, or a step that was left, is nothing to lose. A sheet with
  // steps that keeps what was typed passes `dirty` instead.
  const changed = useCallback(() => [...fields.current].some(([field, before]) => field.isConnected && valueOf(field) !== before), []);
  return { ref, changed, swipe };
}
