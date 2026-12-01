"use client";
import { useEffect, useLayoutEffect, useState } from "react";

/**
 * Grows a one-line title textarea to fit its text, so a long title wraps instead of being cut off on a phone. Covers browsers without
 * CSS `field-sizing` (Safari). Returns a callback ref: each newly mounted field is sized at once, again when the value changes, and when
 * its width changes (in the next frame, so setting the height never re-triggers the observer).
 */
export function useAutoGrow(value: string) {
  const [element, setElement] = useState<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => { if (element) fit(element); }, [element, value]);
  useEffect(() => {
    if (!element) return;
    let width = element.clientWidth, frame = 0;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(element));
    });
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [element]);
  return setElement;
}
function fit(element: HTMLTextAreaElement) {
  element.style.height = "auto";
  element.style.height = `${element.scrollHeight}px`;
}
