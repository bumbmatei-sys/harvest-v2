"use client"
/**
 * Focus goes back to what opened a sheet or dialog. Radix only knows the opener when it is a Trigger of the same root; a controlled window (opened by state)
 * would leave the keyboard at the top of the page. So the last focused places are remembered, and a window returns to the newest one that is still on screen
 * (a menu item that closed with its menu is skipped, its menu button is next).
 */
import * as React from "react"

const places: HTMLElement[] = []
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (event) => {
    const target = event.target
    if (!(target instanceof HTMLElement) || target === document.body) return
    places.push(target)
    if (places.length > 30) places.shift()
  }, true)
}

export function useReturnFocus() {
  const window_ = React.useRef<HTMLElement | null>(null)
  const openers = React.useRef<HTMLElement[]>([])
  const opened = React.useCallback((element: HTMLElement | null) => {
    if (!element || element === window_.current) return
    window_.current = element
    openers.current = places.filter((place) => !element.contains(place)).reverse()
  }, [])
  /** For `onCloseAutoFocus`: a screen that moves focus itself (preventDefault) keeps its own. */
  const back = React.useCallback((event: Event, theirs?: (event: Event) => void) => {
    theirs?.(event)
    const to = openers.current.find((place) => place.isConnected && place.getClientRects().length > 0 && !place.closest("[inert],[aria-hidden=true]"))
    window_.current = null
    if (event.defaultPrevented || !to) return
    event.preventDefault()
    to.focus({ preventScroll: true })
  }, [])
  return { opened, back }
}
