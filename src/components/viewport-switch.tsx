/** Harvest-owned, not visual: picks which of two already-built trees a page shows. */
"use client";
import { useSyncExternalStore } from "react";

const query = "(min-width: 1024px)";
const subscribe = (callback: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
};

/**
 * A page with a separate phone layout (below 1024px) and desktop layout. The server and the first render send both, each hidden by CSS at the other
 * width, so neither flashes; once hydrated only the tree for the current width stays in the document (no duplicated headings, texts or controls).
 */
export function ViewportSwitch({ phone, desktop }: { phone: React.ReactNode; desktop: React.ReactNode }) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => null);
  // The wrappers stay in place, so the tree that is kept is not mounted again.
  return <><div className="contents lg:hidden" data-viewport="phone">{wide === true ? null : phone}</div>
    <div className="contents max-lg:hidden" data-viewport="desktop">{wide === false ? null : desktop}</div></>;
}
