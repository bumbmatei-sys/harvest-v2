"use client"
import * as React from "react"
import { REDUCED_MOTION_QUERY } from "@/lib/motion"
import { useGlass } from "@/components/ui/use-glass"

/** What marks the chosen item in any option row or bottom bar. */
const chosen = '[aria-current]:not([aria-current="false"]), [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [data-state="on"]'

/** Links that are choices in a row: tapping one moves the selection at once, before its page is in. */
const choices = "[data-chip], [data-phone-tab], [data-community-tab]"
/** Interactive items inside a scrubbing bottom bar. */
const scrubItems = "a[href], button:not(:disabled)"
/** A page that has not arrived by then is not coming: the selection goes back to the page on screen. */
const giveUpMs = 10_000
/** Pointer travel before the highlight leaves its item and lies under the finger. */
const followThresholdPx = 3
/** Travel past which a touch is a glide, no longer a tap. */
const scrubThresholdPx = 10
/** A release faster than this (px per ms, over the last moments) is a flick: if the finger has not reached the next item yet, it goes one on. */
const flickSpeed = 0.5
const flickWindowMs = 80
const spring = "transform 320ms cubic-bezier(0.22, 1.2, 0.36, 1), width 320ms cubic-bezier(0.22, 1.2, 0.36, 1)"
/** Vertical distance outside the bar that cancels a glide without navigating. */
const scrubCancelMarginPx = 48

type Box = { x: number; y: number; width: number; height: number; radius: string; moved: boolean }
/** An item of a scrubbing row as it was at touch down: its highlight and its middle across the screen. */
type Stop = { item: HTMLElement; box: Omit<Box, "moved">; middle: number }
/** Where the selection last lay, by name, for a row that is mounted again on the next screen. */
const remembered = new Map<string, { box: Box; at: number }>()

function measureBox(row: HTMLElement, item: HTMLElement, target?: string): Omit<Box, "moved"> | null {
  // An item whose fill is on an inner pill marks that pill `data-glass-target`.
  const part = item.querySelector<HTMLElement>(target ?? "[data-glass-target]") ?? item
  if (!part.offsetWidth) return null
  // Layout offsets, not screen rectangles: a dialog zooming in or a drawer sliding up must not shrink or shift the glass.
  let left = 0, top = 0
  for (let node: HTMLElement | null = part; node && node !== row; node = node.offsetParent as HTMLElement | null) { left += node.offsetLeft; top += node.offsetTop }
  // Compact chips and toggle items draw their pill on ::before, smaller than the 44px target.
  const pill = getComputedStyle(part, "::before"), drawn = pill.content !== "none" && pill.display !== "none" && pill.position === "absolute" && pill.borderRadius !== "0px"
  const inset = (side: string) => (drawn ? parseFloat(side) || 0 : 0)
  return { x: left + inset(pill.left), y: top + inset(pill.top), width: part.offsetWidth - inset(pill.left) - inset(pill.right),
    height: part.offsetHeight - inset(pill.top) - inset(pill.bottom), radius: drawn ? pill.borderRadius : getComputedStyle(part).borderRadius }
}

const scrubStops = (row: HTMLElement, target?: string): Stop[] => [...row.querySelectorAll<HTMLElement>(scrubItems)]
  .filter((item) => item.offsetWidth > 0 && item.getAttribute("aria-disabled") !== "true")
  .flatMap((item) => { const box = measureBox(row, item, target), rect = item.getBoundingClientRect(); return box ? [{ item, box, middle: rect.left + rect.width / 2 }] : [] })

const nearest = (stops: Stop[], x: number) => stops.reduce((best, stop) => (Math.abs(stop.middle - x) < Math.abs(best.middle - x) ? stop : best))

/** The highlight with its middle under `x`: between two items it is between them in width and height too. */
function under(stops: Stop[], x: number): Omit<Box, "moved"> {
  const first = stops[0], last = stops[stops.length - 1], at = Math.max(first.middle, Math.min(x, last.middle))
  const right = stops.find((stop) => stop.middle >= at) ?? last, left = stops[Math.max(0, stops.indexOf(right) - 1)]
  const share = right === left ? 0 : (at - left.middle) / (right.middle - left.middle)
  const mix = (from: number, to: number) => from + (to - from) * share
  const width = mix(left.box.width, right.box.width)
  return { x: mix(left.box.x + left.box.width / 2, right.box.x + right.box.width / 2) - width / 2, y: mix(left.box.y, right.box.y), width, height: mix(left.box.height, right.box.height), radius: nearest(stops, at).box.radius }
}

const reducedNow = () => window.matchMedia(REDUCED_MOTION_QUERY).matches

/**
 * The glass selection that glides from one choice to the next (founder, 22 Dec 2026). Put it as the first child of a `relative` row: it measures the
 * chosen item and lies under it. It draws the item's own selected look (`className`, so text contrast is what it was) with a Glisse rim over it, and
 * marks the row `data-glass-on` so the item stops drawing that fill itself. Until the chunk is there, or with no single chosen item, nothing is
 * drawn and the row keeps its plain look. A tapped link takes the glass while its page loads and gives it back if nothing arrives; a question asked
 * before leaving stops the tap before it gets here. `aria-current` stays on the page on screen. `target` picks the part of the item that carries the fill (a tab's inner pill).
 * With `scrub`, sliding along the row keeps the highlight exactly under the finger (moved outside React, once per frame) and opens the nearest item on
 * release, a flick the next one; sliding up or down off the row cancels. Such a row needs no glass to do this: without it the plain highlight is drawn
 * only while something is under way. `onIntent` hears which link the finger is on.
 */
export function GlassSelection({ className, target, items = chosen, as: Tag = "span", remember, scrub = false, onIntent }: { /** The link under the finger: at touch down and each time the gliding highlight rests on another. */ onIntent?: (href: string) => void; className?: string; target?: string; items?: string; /** `li` inside a list. */ as?: "span" | "li"; /** Glide on from where the last row of this name had it (the phone dock). */ remember?: string; /** Allow horizontal pointer scrubbing along the bottom bar. */ scrub?: boolean }) {
  const glass = useGlass()
  const node = React.useRef<HTMLElement | null>(null)
  const arrived = React.useRef<{ box: Box; at: number } | null | undefined>(undefined)
  const [box, setBox] = React.useState<Box | null>(null)
  const [reduced, setReduced] = React.useState(false)
  // While a finger has the highlight, nothing else moves it.
  const dragging = React.useRef(false)
  // A render while the finger is down (the glass arriving) must not take the highlight away from it.
  const redraw = React.useRef<(() => void) | null>(null)
  React.useLayoutEffect(() => { if (dragging.current) redraw.current?.() })
  const intent = React.useRef(onIntent)
  React.useLayoutEffect(() => { intent.current = onIntent })

  React.useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const sync = () => setReduced(query.matches)
    sync()
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])

  // Before paint, so a row mounted again on the next screen never shows a frame without its highlight.
  React.useLayoutEffect(() => {
    const own = node.current, row = own?.parentElement
    if ((!glass && !scrub) || !own || !row) return
    let frame = 0, glide = 0
    // The tapped link while its page loads, and what was chosen when it was tapped.
    let pending: { item: HTMLElement; was: Element | null } | null = null, timer = 0, dialogs: MutationObserver | null = null
    const settle = () => {
      pending?.item.removeAttribute("data-glass-pending")
      if (!dragging.current) row.removeAttribute("data-glass-moving")
      pending = null; clearTimeout(timer); dialogs?.disconnect()
    }
    const measure = () => {
      if (dragging.current) return
      const found = row.querySelectorAll<HTMLElement>(items)
      const chosenNow = found.length === 1 ? found[0] : null
      if (pending && (!row.contains(pending.item) || chosenNow !== pending.was)) settle()
      // Without the glass, a scrubbing row at rest keeps its own plain look.
      const item = pending?.item ?? (glass ? chosenNow : null)
      const next = item ? measureBox(row, item, target) : null
      if (!next) { row.removeAttribute("data-glass-on"); own.hidden = true; setBox(null); return }
      own.hidden = false
      row.setAttribute("data-glass-on", "")
      // Read once for this row, and kept until the glide has happened: a second run of the effect (strict mode) must not read its own answer.
      if (arrived.current === undefined) arrived.current = (remember && remembered.get(remember)) || null
      if (remember) remembered.set(remember, { box: { ...next, moved: false }, at: performance.now() })
      // A row just mounted starts where the last one left the selection, then glides.
      const before = arrived.current
      if (before && performance.now() - before.at < 60_000) {
        setBox(before.box)
        // Two frames, so the start is painted; its own handles, so a size change meanwhile does not put the glide off.
        if (!glide) glide = requestAnimationFrame(() => { glide = requestAnimationFrame(() => { glide = 0; arrived.current = null; measure() }) })
        return
      }
      setBox((was) => (was && was.x === next.x && was.y === next.y && was.width === next.width && was.height === next.height ? was : { ...next, moved: Boolean(was) }))
    }
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure) }
    const tapped = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null
      if (!link?.matches(choices) || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === "_blank") return
      // A tap back on the page on screen ends the wait for another one at once.
      if (link.href === location.href) { settle(); return later() }
      const found = row.querySelectorAll<HTMLElement>(items), was = found.length === 1 ? found[0] : null
      settle()
      if (link === was) return later()
      pending = { item: link, was }
      link.setAttribute("data-glass-pending", ""); row.setAttribute("data-glass-moving", "")
      timer = window.setTimeout(() => { settle(); later() }, giveUpMs)
      // Something asked or opened instead of leaving.
      dialogs = new MutationObserver(() => { if (document.querySelector("[role=alertdialog]")) { settle(); later() } })
      dialogs.observe(document.body, { childList: true, subtree: true })
      measure()
    }
    row.addEventListener("click", tapped)
    measure()
    const changes = new MutationObserver(later)
    changes.observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "aria-pressed", "aria-selected", "aria-checked", "data-state", "data-dock-chosen", "data-glass-rest"] })
    const sizes = new ResizeObserver(later)
    sizes.observe(row)
    for (const child of row.children) if (child !== own) sizes.observe(child)
    return () => {
      cancelAnimationFrame(frame); cancelAnimationFrame(glide); settle(); row.removeEventListener("click", tapped); changes.disconnect(); sizes.disconnect()
      if (!dragging.current) row.removeAttribute("data-glass-on")
    }
  }, [glass, items, target, remember, scrub])

  // The glide runs with or without the glass and with reduced motion (then without the spring). It writes the highlight's place straight to the element.
  React.useEffect(() => {
    const own = node.current, row = own?.parentElement
    if (!scrub || !own || !row) return
    type Drag = { pointerId: number; startX: number; startY: number; x: number; stops: Stop[]; following: boolean; active: boolean; hovered: Stop | null; trail: { x: number; at: number }[] }
    let drag: Drag | null = null
    let suppressClick = false, suppressTimer = 0, restTimer = 0, frame = 0, dispatching = false

    const place = (box: Omit<Box, "moved">, glide: boolean) => {
      own.hidden = false
      Object.assign(own.style, { position: "absolute", left: "0px", top: "0px", width: `${box.width}px`, height: `${box.height}px`, borderRadius: box.radius, transform: `translate(${box.x}px, ${box.y}px)`,
        transition: glide && !reducedNow() ? spring : "none", pointerEvents: "none", zIndex: "0" })
    }
    const hover = (current: Drag, next: Stop | null) => {
      if (next?.item === current.hovered?.item) return
      current.hovered?.item.removeAttribute("data-glass-pending")
      current.hovered = next
      if (!next) return
      next.item.setAttribute("data-glass-pending", "")
      navigator.vibrate?.(8)
      if (next.item instanceof HTMLAnchorElement) intent.current?.(next.item.getAttribute("href")!)
    }
    const draw = () => {
      frame = 0
      if (!drag) return
      row.setAttribute("data-glass-on", "")
      place(under(drag.stops, drag.x), false)
      hover(drag, nearest(drag.stops, drag.x))
    }
    redraw.current = draw
    // The row's own state, drawn again (or, without the glass, nothing): an attribute the observer watches is touched.
    const rest = () => { const chosenNow = row.querySelector<HTMLElement>(items); chosenNow?.toggleAttribute("data-glass-rest") }
    /** Ends the finger's hold and lays the highlight on `stop`, or back on the chosen item. */
    const end = (current: Drag, stop: Stop | null) => {
      drag = null
      cancelAnimationFrame(frame); frame = 0
      current.hovered?.item.removeAttribute("data-glass-pending")
      row.removeAttribute("data-glass-moving")
      if (!current.following) return
      dragging.current = false
      const chosenNow = row.querySelectorAll<HTMLElement>(items)
      const to = stop ?? current.stops.find((each) => chosenNow.length === 1 && each.item === chosenNow[0]) ?? null
      if (to) {
        row.setAttribute("data-glass-on", "")
        place(to.box, true)
        setBox({ ...to.box, moved: true })
        // The next screen's bar starts where this one ends.
        if (remember) remembered.set(remember, { box: { ...to.box, moved: false }, at: performance.now() })
      }
      clearTimeout(restTimer)
      restTimer = window.setTimeout(rest, stop ? 320 : 0)
    }
    const cancel = () => { if (drag) end(drag, null) }
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return
      suppressClick = false
      clearTimeout(suppressTimer)
      cancel()
      const hit = event.target instanceof Element ? event.target.closest<HTMLElement>(scrubItems) : null
      if (hit && !row.contains(hit)) return
      const stops = scrubStops(row, target)
      if (!stops.length) return
      drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX, stops, following: false, active: false, hovered: null, trail: [{ x: event.clientX, at: event.timeStamp }] }
      if (hit instanceof HTMLAnchorElement) intent.current?.(hit.getAttribute("href")!)
    }
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
      const rect = row.getBoundingClientRect()
      const first = !drag.following
      if (first) {
        if (Math.hypot(dx, dy) < followThresholdPx) return
        if (Math.abs(dy) > Math.abs(dx)) return
        drag.following = dragging.current = true
        clearTimeout(restTimer)
      }
      if (!drag.active && Math.hypot(dx, dy) >= scrubThresholdPx) {
        drag.active = true
        try { row.setPointerCapture(event.pointerId) } catch { /* unsupported or already released */ }
        row.setAttribute("data-glass-moving", "")
      }
      if (event.clientY < rect.top - scrubCancelMarginPx || event.clientY > rect.bottom + scrubCancelMarginPx) return cancel()
      drag.x = event.clientX
      drag.trail = [...drag.trail.filter((sample) => event.timeStamp - sample.at <= flickWindowMs), { x: event.clientX, at: event.timeStamp }]
      // The first step is drawn at once; after it, once per frame.
      if (first) draw()
      else frame ||= requestAnimationFrame(draw)
    }
    const onUp = (event: PointerEvent) => {
      const current = drag
      if (!current || event.pointerId !== current.pointerId) return
      // A tap: the item takes its own click, and the highlight goes where the page says.
      if (!current.active) return end(current, null)
      const recent = current.trail.filter((sample) => event.timeStamp - sample.at <= flickWindowMs)
      const travel = recent.length > 1 ? recent[recent.length - 1].x - recent[0].x : 0
      const speed = recent.length > 1 ? Math.abs(travel) / Math.max(1, recent[recent.length - 1].at - recent[0].at) : 0
      const reached = nearest(current.stops, event.clientX), started = nearest(current.stops, current.startX)
      const onward = current.stops[current.stops.indexOf(started) + Math.sign(travel)]
      const to = speed > flickSpeed && reached === started && onward ? onward : reached
      const chosenNow = row.querySelectorAll<HTMLElement>(items)
      // The chosen link is where the person already is; the chosen tools button still opens.
      const opens = !(to.item instanceof HTMLAnchorElement && (to.item.href === location.href || (chosenNow.length === 1 && chosenNow[0] === to.item)))
      suppressClick = true
      suppressTimer = window.setTimeout(() => { suppressClick = false }, 250)
      end(current, to)
      if (opens && row.contains(to.item)) {
        dispatching = true
        try { to.item.click() } finally { dispatching = false }
      }
    }
    const onCancel = (event: PointerEvent) => { if (drag && event.pointerId === drag.pointerId) cancel() }
    const onDragStart = (event: DragEvent) => { event.preventDefault() }
    const onClickCapture = (event: MouseEvent) => {
      if (!suppressClick || dispatching) return
      event.preventDefault()
      event.stopPropagation()
      suppressClick = false
      clearTimeout(suppressTimer)
    }

    row.addEventListener("pointerdown", onDown)
    row.addEventListener("pointermove", onMove)
    row.addEventListener("pointerup", onUp)
    row.addEventListener("pointercancel", onCancel)
    row.addEventListener("dragstart", onDragStart)
    row.addEventListener("click", onClickCapture, { capture: true })
    return () => {
      cancel()
      redraw.current = null
      dragging.current = false
      clearTimeout(suppressTimer); clearTimeout(restTimer)
      row.removeEventListener("pointerdown", onDown)
      row.removeEventListener("pointermove", onMove)
      row.removeEventListener("pointerup", onUp)
      row.removeEventListener("pointercancel", onCancel)
      row.removeEventListener("dragstart", onDragStart)
      row.removeEventListener("click", onClickCapture, { capture: true })
    }
  }, [scrub, items, target, remember])

  const Surface = glass?.GlassSurface
  const keep = (element: HTMLElement | null) => { node.current = element }
  return <Tag ref={keep} aria-hidden="true" data-glass-selection="" hidden={!box || (!Surface && !scrub)}
    className={className} style={box ? { position: "absolute", left: 0, top: 0, width: box.width, height: box.height, borderRadius: box.radius, transform: `translate(${box.x}px, ${box.y}px)`,
      transition: box.moved && !reduced ? spring : "none", pointerEvents: "none", zIndex: 0 } : { position: "absolute" }}>
    {box && Surface && <Surface variant="clear" style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} />}
  </Tag>
}
