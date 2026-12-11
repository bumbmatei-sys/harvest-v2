"use client"
import { useSyncExternalStore } from "react"

// The `phone-list` variant (globals.css): below 1024px on a section list page of the phone shell (`[data-phone-shell="list"]`).
const QUERY = "(max-width: 1023.98px)"
function subscribe(callback: () => void) {
  const media = window.matchMedia(QUERY)
  media.addEventListener("change", callback)
  return () => media.removeEventListener("change", callback)
}
const snapshot = () => window.matchMedia(QUERY).matches && document.querySelector('[data-phone-shell="list"]') !== null

/**
 * True where the `phone-list` CSS variant applies, so a list that keeps a phone block and a desktop table side by side renders its one empty or
 * no-match state in the block that shows (never twice: a hidden copy still reaches tests and assistive technology). The server and the first render
 * report false, so the desktop table carries it until hydration.
 */
export function usePhoneList() {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}
