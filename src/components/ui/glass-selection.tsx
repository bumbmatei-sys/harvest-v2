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
/** Minimum pointer travel before a touch becomes a glide rather than a tap. */
const scrubThresholdPx = 8
/** Vertical distance outside the bar that cancels a glide without navigating. */
const scrubCancelMarginPx = 48

type Box = { x: number; y: number; width: number; height: number; radius: string; moved: boolean }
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

function itemAtX(row: HTMLElement, clientX: number): HTMLElement | null {
  const candidates = [...row.querySelectorAll<HTMLElement>(scrubItems)].filter((el) => el.offsetWidth > 0 && el.getAttribute("aria-disabled") !== "true")
  if (!candidates.length) return null
  const clamped = Math.max(candidates[0].getBoundingClientRect().left, Math.min(clientX, candidates[candidates.length - 1].getBoundingClientRect().right - 1))
  let closest: HTMLElement | null = null, bestDist = Infinity
  for (const el of candidates) {
    const rect = el.getBoundingClientRect()
    if (clamped >= rect.left && clamped <= rect.right) return el
    const dist = Math.abs(clamped - (rect.left + rect.width / 2))
    if (dist < bestDist) { bestDist = dist; closest = el }
  }
  return closest
}

/**
 * The glass selection that glides from one choice to the next (founder, 22 Dec 2026). Put it as the first child of a `relative` row: it measures the
 * chosen item and lies under it. It draws the item's own selected look (`className`, so text contrast is what it was) with a Glisse rim over it, and
 * marks the row `data-glass-on` so the item stops drawing that fill itself. Until the chunk is there, or with no single chosen item, nothing is
 * drawn and the row keeps its plain look. A tapped link takes the glass while its page loads and gives it back if nothing arrives; a question asked
 * before leaving stops the tap before it gets here. `aria-current` stays on the page on screen. `target` picks the part of the item that carries the fill (a tab's inner pill).
 * With `scrub`, sliding horizontally along the row glides the highlight under the finger and navigates on release; sliding vertically outside cancels.
 */
export function GlassSelection({ className, target, items = chosen, as: Tag = "span", remember, scrub = false }: { className?: string; target?: string; items?: string; /** `li` inside a list. */ as?: "span" | "li"; /** Glide on from where the last row of this name had it (the phone dock). */ remember?: string; /** Allow horizontal pointer scrubbing along the bottom bar. */ scrub?: boolean }) {
  const glass = useGlass()
  const node = React.useRef<HTMLElement | null>(null)
  const arrived = React.useRef<{ box: Box; at: number } | null | undefined>(undefined)
  const [box, setBox] = React.useState<Box | null>(null)
  const [reduced, setReduced] = React.useState(false)
  const previewRef = React.useRef<((item: HTMLElement | null) => void) | null>(null)

  React.useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION_QUERY)
    const sync = () => setReduced(query.matches)
    sync()
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [])

  React.useEffect(() => {
    const own = node.current, row = own?.parentElement
    if (!glass || !own || !row) return
    let frame = 0, glide = 0
    // The tapped link while its page loads, and what was chosen when it was tapped.
    let pending: { item: HTMLElement; was: Element | null } | null = null, timer = 0, dialogs: MutationObserver | null = null
    // The item currently under the finger during an active scrub.
    let scrubbed: HTMLElement | null = null
    const settle = () => {
      pending?.item.removeAttribute("data-glass-pending"); row.removeAttribute("data-glass-moving")
      pending = null; clearTimeout(timer); dialogs?.disconnect()
    }
    const measure = () => {
      const found = row.querySelectorAll<HTMLElement>(items)
      const chosenNow = found.length === 1 ? found[0] : null
      if (!scrubbed && pending && (!row.contains(pending.item) || chosenNow !== pending.was)) settle()
      const item = scrubbed ?? pending?.item ?? chosenNow
      const next = item ? measureBox(row, item, target) : null
      if (!next) { row.removeAttribute("data-glass-on"); setBox(null); return }
      row.setAttribute("data-glass-on", "")
      // Read once for this row, and kept until the glide has happened: a second run of the effect (strict mode) must not read its own answer.
      if (arrived.current === undefined) arrived.current = (remember && remembered.get(remember)) || null
      if (remember && !scrubbed) remembered.set(remember, { box: { ...next, moved: false }, at: performance.now() })
      // A row just mounted starts where the last one left the selection, then glides.
      const before = arrived.current
      if (!scrubbed && before && performance.now() - before.at < 60_000) {
        setBox(before.box)
        // Two frames, so the start is painted; its own handles, so a size change meanwhile does not put the glide off.
        if (!glide) glide = requestAnimationFrame(() => { glide = requestAnimationFrame(() => { glide = 0; arrived.current = null; measure() }) })
        return
      }
      setBox((was) => (was && was.x === next.x && was.y === next.y && was.width === next.width && was.height === next.height ? was : { ...next, moved: Boolean(was) }))
    }
    previewRef.current = (item: HTMLElement | null) => {
      scrubbed = item
      measure()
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
    changes.observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "aria-pressed", "aria-selected", "aria-checked", "data-state", "data-dock-chosen"] })
    const sizes = new ResizeObserver(later)
    sizes.observe(row)
    for (const child of row.children) if (child !== own) sizes.observe(child)
    return () => {
      previewRef.current = null
      cancelAnimationFrame(frame); cancelAnimationFrame(glide); settle(); row.removeEventListener("click", tapped); changes.disconnect(); sizes.disconnect(); row.removeAttribute("data-glass-on")
    }
  }, [glass, items, target, remember])

  // Pointer scrubbing runs independently of Glisse loading so reduced-motion users can still glide and navigate on release.
  React.useEffect(() => {
    const row = node.current?.parentElement
    if (!scrub || !row) return
    let drag: { pointerId: number; startX: number; startY: number; active: boolean; captured: boolean; hovered: HTMLElement | null } | null = null
    let suppressClick = false, suppressTimer = 0, dispatching = false

    const clearHover = (target = drag) => {
      target?.hovered?.removeAttribute("data-glass-pending")
      if (target) target.hovered = null
    }
    const release = (target: NonNullable<typeof drag>) => {
      if (target.captured) {
        target.captured = false
        try { row.releasePointerCapture(target.pointerId) } catch { /* already released */ }
      }
    }
    const cancelScrub = () => {
      const current = drag
      if (!current) return
      drag = null
      clearHover(current)
      release(current)
      if (current.active) {
        row.removeAttribute("data-glass-moving")
        previewRef.current?.(null)
      }
    }
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return
      suppressClick = false
      clearTimeout(suppressTimer)
      const hit = event.target instanceof Element ? event.target.closest<HTMLElement>(scrubItems) : null
      if (hit && !row.contains(hit)) return
      drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, active: false, captured: false, hovered: null }
    }
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY
      if (!drag.active) {
        if (Math.hypot(dx, dy) < scrubThresholdPx) return
        const rect = row.getBoundingClientRect()
        if (Math.abs(dy) > Math.abs(dx) && (event.clientY < rect.top - 12 || event.clientY > rect.bottom + 12)) {
          drag = null
          return
        }
        drag.active = true
        try { row.setPointerCapture(event.pointerId); drag.captured = true } catch { /* unsupported or already released */ }
        row.setAttribute("data-glass-moving", "")
      }
      const rect = row.getBoundingClientRect()
      if (event.clientY < rect.top - scrubCancelMarginPx || event.clientY > rect.bottom + scrubCancelMarginPx) {
        cancelScrub()
        return
      }
      const next = itemAtX(row, event.clientX)
      if (next !== drag.hovered) {
        drag.hovered?.removeAttribute("data-glass-pending")
        drag.hovered = next
        if (next) next.setAttribute("data-glass-pending", "")
        previewRef.current?.(next)
      }
    }
    const onUp = (event: PointerEvent) => {
      const current = drag
      if (!current || event.pointerId !== current.pointerId) return
      if (!current.active) { drag = null; return }
      const targetItem = current.hovered
      const wasCaptured = current.captured
      const found = row.querySelectorAll<HTMLElement>(items)
      const chosenNow = found.length === 1 ? found[0] : null
      drag = null
      clearHover(current)
      release(current)
      if (wasCaptured || targetItem !== chosenNow) {
        suppressClick = true
        clearTimeout(suppressTimer)
        suppressTimer = window.setTimeout(() => { suppressClick = false }, 250)
      }
      row.removeAttribute("data-glass-moving")
      previewRef.current?.(null)
      if (targetItem && targetItem !== chosenNow && row.contains(targetItem)) {
        const isSameHref = targetItem instanceof HTMLAnchorElement && targetItem.href === location.href
        if (!isSameHref) {
          dispatching = true
          try { targetItem.click() } finally { dispatching = false }
        }
      }
    }
    const onCancel = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      cancelScrub()
    }
    const onLostCapture = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      cancelScrub()
    }
    const onDragStart = (event: DragEvent) => {
      event.preventDefault()
    }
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
    row.addEventListener("lostpointercapture", onLostCapture)
    row.addEventListener("dragstart", onDragStart)
    row.addEventListener("click", onClickCapture, { capture: true })
    return () => {
      cancelScrub()
      clearTimeout(suppressTimer)
      row.removeEventListener("pointerdown", onDown)
      row.removeEventListener("pointermove", onMove)
      row.removeEventListener("pointerup", onUp)
      row.removeEventListener("pointercancel", onCancel)
      row.removeEventListener("lostpointercapture", onLostCapture)
      row.removeEventListener("dragstart", onDragStart)
      row.removeEventListener("click", onClickCapture, { capture: true })
    }
  }, [scrub, items])

  const Surface = glass?.GlassSurface
  const keep = (element: HTMLElement | null) => { node.current = element }
  return <Tag ref={keep} aria-hidden="true" data-glass-selection="" hidden={!box || !Surface}
    className={className} style={box ? { position: "absolute", left: 0, top: 0, width: box.width, height: box.height, borderRadius: box.radius, transform: `translate(${box.x}px, ${box.y}px)`,
      transition: box.moved && !reduced ? "transform 320ms cubic-bezier(0.22, 1.2, 0.36, 1), width 320ms cubic-bezier(0.22, 1.2, 0.36, 1)" : "none", pointerEvents: "none", zIndex: 0 } : { position: "absolute" }}>
    {box && Surface && <Surface variant="clear" style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} />}
  </Tag>
}
