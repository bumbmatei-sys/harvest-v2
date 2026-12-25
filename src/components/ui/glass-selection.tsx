"use client"
import * as React from "react"
import { useGlass } from "@/components/ui/use-glass"

/** What marks the chosen item in any option row or bottom bar. */
const chosen = '[aria-current]:not([aria-current="false"]), [aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [data-state="on"]'

/** Links that are choices in a row: tapping one moves the selection at once, before its page is in. */
const choices = "[data-chip], [data-phone-tab], [data-community-tab]"
/** A page that has not arrived by then is not coming: the selection goes back to the page on screen. */
const giveUpMs = 10_000

type Box = { x: number; y: number; width: number; height: number; radius: string; moved: boolean }
/** Where the selection last lay, by name, for a row that is mounted again on the next screen. */
const remembered = new Map<string, { box: Box; at: number }>()

/**
 * The glass selection that glides from one choice to the next (founder, 22 Dec 2026). Put it as the first child of a `relative` row: it measures the
 * chosen item and lies under it. It draws the item's own selected look (`className`, so text contrast is what it was) with a Glisse rim over it, and
 * marks the row `data-glass-on` so the item stops drawing that fill itself. Until the chunk is there, or with no single chosen item, nothing is
 * drawn and the row keeps its plain look. A tapped link takes the glass while its page loads and gives it back if nothing arrives; a question asked
 * before leaving stops the tap before it gets here. `aria-current` stays on the page on screen. `target` picks the part of the item that carries the fill (a tab's inner pill).
 */
export function GlassSelection({ className, target, items = chosen, as: Tag = "span", remember }: { className?: string; target?: string; items?: string; /** `li` inside a list. */ as?: "span" | "li"; /** Glide on from where the last row of this name had it (the phone dock). */ remember?: string }) {
  const glass = useGlass()
  const node = React.useRef<HTMLElement | null>(null)
  const arrived = React.useRef<{ box: Box; at: number } | null | undefined>(undefined)
  const [box, setBox] = React.useState<Box | null>(null)
  React.useEffect(() => {
    const own = node.current, row = own?.parentElement
    if (!glass || !own || !row) return
    let frame = 0, glide = 0
    // The tapped link while its page loads, and what was chosen when it was tapped.
    let pending: { item: HTMLElement; was: Element | null } | null = null, timer = 0, dialogs: MutationObserver | null = null
    const settle = () => {
      pending?.item.removeAttribute("data-glass-pending"); row.removeAttribute("data-glass-moving")
      pending = null; clearTimeout(timer); dialogs?.disconnect()
    }
    const measure = () => {
      const found = row.querySelectorAll<HTMLElement>(items)
      const chosenNow = found.length === 1 ? found[0] : null
      if (pending && (!row.contains(pending.item) || chosenNow !== pending.was)) settle()
      const item = pending?.item ?? chosenNow
      // An item whose fill is on an inner pill marks that pill `data-glass-target`.
      const part = item ? item.querySelector<HTMLElement>(target ?? "[data-glass-target]") ?? item : item
      if (!part || !part.offsetWidth) { row.removeAttribute("data-glass-on"); setBox(null); return }
      // Layout offsets, not screen rectangles: a dialog zooming in or a drawer sliding up must not shrink or shift the glass.
      let left = 0, top = 0
      for (let node: HTMLElement | null = part; node && node !== row; node = node.offsetParent as HTMLElement | null) { left += node.offsetLeft; top += node.offsetTop }
      // Compact chips and toggle items draw their pill on ::before, smaller than the 44px target.
      const pill = getComputedStyle(part, "::before"), drawn = pill.content !== "none" && pill.display !== "none" && pill.position === "absolute" && pill.borderRadius !== "0px"
      const inset = (side: string) => (drawn ? parseFloat(side) || 0 : 0)
      const next = { x: left + inset(pill.left), y: top + inset(pill.top), width: part.offsetWidth - inset(pill.left) - inset(pill.right),
        height: part.offsetHeight - inset(pill.top) - inset(pill.bottom), radius: drawn ? pill.borderRadius : getComputedStyle(part).borderRadius }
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
    changes.observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "aria-pressed", "aria-selected", "aria-checked", "data-state", "data-dock-chosen"] })
    const sizes = new ResizeObserver(later)
    sizes.observe(row)
    for (const child of row.children) if (child !== own) sizes.observe(child)
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(glide); settle(); row.removeEventListener("click", tapped); changes.disconnect(); sizes.disconnect(); row.removeAttribute("data-glass-on") }
  }, [glass, items, target, remember])
  const Surface = glass?.GlassSurface
  const keep = (element: HTMLElement | null) => { node.current = element }
  return <Tag ref={keep} aria-hidden="true" data-glass-selection="" hidden={!box || !Surface}
    className={className} style={box ? { position: "absolute", left: 0, top: 0, width: box.width, height: box.height, borderRadius: box.radius, transform: `translate(${box.x}px, ${box.y}px)`,
      transition: box.moved ? "transform 320ms cubic-bezier(0.22, 1.2, 0.36, 1), width 320ms cubic-bezier(0.22, 1.2, 0.36, 1)" : "none", pointerEvents: "none", zIndex: 0 } : { position: "absolute" }}>
    {box && Surface && <Surface variant="clear" style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} />}
  </Tag>
}
