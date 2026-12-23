"use client"
import * as React from "react"
import { REDUCED_MOTION_QUERY } from "@/lib/motion"

/**
 * The Glisse chunk (ui/glass.tsx), fetched once after the page is usable and shared by everything that draws glass. Null until it is there, and for
 * good when it cannot load or the person asks for less motion or transparency: the plain look stays.
 */
type Module = typeof import("@/components/ui/glass")
let loaded: Module | null = null
let requested = false
const waiting = new Set<() => void>()
const plain = `${REDUCED_MOTION_QUERY}, (prefers-reduced-transparency: reduce)`

function subscribe(notify: () => void) {
  const query = window.matchMedia(plain)
  waiting.add(notify)
  query.addEventListener("change", notify)
  if (!requested && !query.matches) {
    requested = true
    const load = () => void import("@/components/ui/glass").then((module) => { loaded = module; waiting.forEach((each) => each()) }, () => { /* the plain look stays */ })
    const idle = () => { if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 2000 }); else setTimeout(load, 200) }
    if (document.readyState === "complete") idle()
    else window.addEventListener("load", idle, { once: true })
  }
  return () => { waiting.delete(notify); query.removeEventListener("change", notify) }
}

export function useGlass(): Module | null {
  return React.useSyncExternalStore(subscribe, () => (window.matchMedia(plain).matches ? null : loaded), () => null)
}
