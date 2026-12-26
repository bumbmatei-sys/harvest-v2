"use client"
import { useSyncExternalStore } from "react"

// True below 1024px while the unified phone menu is on (`[data-unified-phone]` on the shell). The server and the first render report false.
const QUERY = "(max-width: 1023.98px)"
function subscribe(callback: () => void) {
  const media = window.matchMedia(QUERY)
  media.addEventListener("change", callback)
  return () => media.removeEventListener("change", callback)
}
const snapshot = () => window.matchMedia(QUERY).matches && document.querySelector("[data-unified-phone]") !== null

/** For a screen that draws a different phone block with the unified menu (Finance's balance panel) instead of hiding a copy with CSS, so tests and assistive technology see one. */
export function useUnifiedPhone() {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
