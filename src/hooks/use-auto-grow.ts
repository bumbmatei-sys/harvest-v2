"use client";
import { useLayoutEffect, type RefObject } from "react";

/**
 * Grows a one-line title textarea to fit its text, so a long title wraps instead of being cut off on a phone. Covers browsers without
 * CSS `field-sizing` (Safari): the height follows the content on every value change and on resize.
 */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string) {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const fit = () => { element.style.height = "auto"; element.style.height = `${element.scrollHeight}px`; };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element.parentElement ?? element);
    return () => observer.disconnect();
  }, [ref, value]);
}
