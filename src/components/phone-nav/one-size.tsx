"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)";
const subscribe = (changed: () => void) => { const media = window.matchMedia(QUERY); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed); };

/**
 * For a screen with a phone version and a computer version that the stylesheet shows one of: only that one is built. A phone (by what the browser
 * says it is) is never sent the computer version. Any other device is sent both, so that no width can flash, and drops the hidden one once the
 * width is known.
 */
export function OneSize({ show, phoneDevice, children }: { show: "phone" | "computer"; phoneDevice: boolean; children: React.ReactNode }) {
  const wide = useSyncExternalStore<boolean | null>(subscribe, () => window.matchMedia(QUERY).matches, () => null);
  if (wide === null) return phoneDevice && show === "computer" ? null : children;
  return wide === (show === "computer") ? children : null;
}
