"use client";
import { useState, useSyncExternalStore } from "react";

const QUERY = "(min-width: 1024px)";
const subscribe = (changed: () => void) => { const media = window.matchMedia(QUERY); media.addEventListener("change", changed); return () => media.removeEventListener("change", changed); };

/**
 * The computer's version of a screen that also has a phone version, the stylesheet showing one. A phone (`phoneDevice`: by what the browser says it
 * is) is not sent it and does not build it, unless its screen is or becomes that wide (turned, unfolded). It then stays. The phone version beside it
 * is never taken away, so what is typed or open there stays; it hides with `lg:has-[~*_[data-computer-version]]:hidden`.
 */
export function ComputerVersion({ phoneDevice, children }: { phoneDevice: boolean; children: React.ReactNode }) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
  const [built, setBuilt] = useState(false);
  if (!phoneDevice) return children;
  if (wide && !built) setBuilt(true);
  return built ? <div data-computer-version="" className="contents">{children}</div> : null;
}
