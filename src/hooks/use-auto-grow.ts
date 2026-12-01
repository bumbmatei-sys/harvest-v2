"use client";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Grows a one-line title textarea to fit its text, so a long title wraps instead of being cut off on a phone. Covers browsers without
 * CSS `field-sizing` (Safari): the height follows the content when the value changes and when the field's width changes. Only width changes
 * refit (in the next frame), so setting the height never re-triggers the observer.
 */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string) {
  const fit = useRef(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  });
  useLayoutEffect(() => { fit.current(); }, [value]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let width = element.clientWidth, frame = 0;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit.current());
    });
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [ref]);
}
