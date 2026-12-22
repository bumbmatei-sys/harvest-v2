"use client"

import * as React from "react"
import { Switch as SwitchPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

/**
 * The app's one on/off switch. It starts as the shadcn (Radix) switch; the Glisse switch (founder, 22 Dec 2026) is its own chunk, fetched once after
 * the page is usable and shared by every switch. Both are the same size, take the same props and give the same role and state, so nothing moves.
 * A switch being pressed or holding focus is left alone until it is free, and if the chunk cannot load the plain one simply stays.
 */
type Glass = (typeof import("@/components/ui/glass"))["GlassSwitch"]
let glass: Glass | null = null
let requested = false
const waiting = new Set<() => void>()

function subscribe(notify: () => void) {
  waiting.add(notify)
  if (!requested) {
    requested = true
    const load = () => void import("@/components/ui/glass").then((module) => { glass = module.GlassSwitch; waiting.forEach((each) => each()) }, () => { /* the plain switch stays */ })
    const idle = () => { if ("requestIdleCallback" in window) window.requestIdleCallback(load, { timeout: 2000 }); else setTimeout(load, 200) }
    if (document.readyState === "complete") idle()
    else window.addEventListener("load", idle, { once: true })
  }
  return () => { waiting.delete(notify) }
}

/**
 * The Glisse switch ignores "the next click" after a touch that turned into a scroll or a drag, and waits for a click that never comes: the next tap
 * on its label, Space or a screen reader's click then does nothing. Clicks that did not start as a press on the switch itself are handled here.
 */
function handleOwnClicks(element: HTMLButtonElement, toggle: () => void) {
  let pressing = false, forget: ReturnType<typeof setTimeout> | undefined
  const down = () => { clearTimeout(forget); pressing = true }
  const up = () => { clearTimeout(forget); forget = setTimeout(() => { pressing = false }, 300) } // after the click this press makes, if it makes one
  const cancel = () => { pressing = false }
  const click = (event: MouseEvent) => {
    if (pressing) { pressing = false; return }
    event.stopImmediatePropagation()
    if (!element.matches(":disabled")) toggle()
  }
  element.addEventListener("pointerdown", down)
  element.addEventListener("pointerup", up)
  element.addEventListener("lostpointercapture", up) // a drag ends without a pointerup on the switch
  element.addEventListener("pointercancel", cancel)
  element.addEventListener("keydown", cancel)
  element.addEventListener("click", click, true)
  return () => {
    clearTimeout(forget)
    element.removeEventListener("pointerdown", down)
    element.removeEventListener("pointerup", up)
    element.removeEventListener("lostpointercapture", up)
    element.removeEventListener("pointercancel", cancel)
    element.removeEventListener("keydown", cancel)
    element.removeEventListener("click", click, true)
  }
}

function Switch({
  className,
  checked,
  defaultChecked,
  onCheckedChange,
  onPointerDown,
  onPointerUp,
  onPointerCancel,
  onFocus,
  onBlur,
  ...props
}: Omit<React.ComponentProps<typeof SwitchPrimitive.Root>, "ref">) {
  const [own, setOwn] = React.useState(defaultChecked ?? false)
  const on = checked ?? own
  const node = React.useRef<HTMLButtonElement | null>(null)
  const change = (next: boolean) => {
    // Also off inside a disabled fieldset, which only `:disabled` sees.
    if (node.current?.matches(":disabled")) return
    setOwn(next); onCheckedChange?.(next)
  }
  const toggle = React.useRef(() => {})
  React.useEffect(() => { toggle.current = () => change(!on) })
  const Loaded = React.useSyncExternalStore(subscribe, () => glass, () => null)
  const [pressed, setPressed] = React.useState(false), [focused, setFocused] = React.useState(false)
  const [Shown, setShown] = React.useState<Glass | null>(null)
  // Latched while rendering: once swapped, a switch stays swapped.
  if (Loaded && !Shown && !pressed && !focused) setShown(() => Loaded)
  // An effect, not a callback ref: Glisse hands the ref over again on every render, which would forget a press half way through.
  React.useEffect(() => (Shown && node.current ? handleOwnClicks(node.current, () => toggle.current()) : undefined), [Shown])
  // A drag on the knob moves the knob, never the sheet around it.
  const shared = { "data-slot": "switch", "data-state": on ? "checked" : "unchecked", "data-sheet-no-swipe": "" }

  if (Shown) {
    // `name`, `value`, `required` and `asChild` belong to the form-aware Radix switch; no switch in the app uses them.
    const { name: _name, value: _value, required: _required, asChild: _asChild, ...rest } = props
    void _name; void _value; void _required; void _asChild
    return <Shown type="button" {...shared} checked={on} onCheckedChange={change} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onFocus={onFocus} onBlur={onBlur}
      className={cn("peer disabled:cursor-not-allowed disabled:opacity-50", className)} {...rest} ref={node} />
  }
  return (
    <SwitchPrimitive.Root
      {...shared}
      checked={on}
      onCheckedChange={change}
      onPointerDown={(event) => { setPressed(true); onPointerDown?.(event) }}
      // After the click this pointer makes.
      onPointerUp={(event) => { setTimeout(() => setPressed(false), 50); onPointerUp?.(event) }}
      onPointerCancel={(event) => { setPressed(false); onPointerCancel?.(event) }}
      onFocus={(event) => { setFocused(true); onFocus?.(event) }}
      onBlur={(event) => { setFocused(false); onBlur?.(event) }}
      ref={node}
      className={cn(
        "peer relative data-[state=checked]:bg-(--lg-on) data-[state=unchecked]:bg-(--lg-off) focus-visible:border-ring focus-visible:ring-ring/50 inline-flex h-[26px] w-[62px] shrink-0 items-center rounded-full border-2 border-transparent transition-all outline-none before:absolute before:-inset-x-2 before:-inset-y-[9px] before:content-[''] focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="bg-(--lg-knob) pointer-events-none block h-[22px] w-9 rounded-full shadow-xs ring-0 transition-transform data-[state=checked]:translate-x-[22px] data-[state=unchecked]:translate-x-0"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
