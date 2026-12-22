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
}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  const [own, setOwn] = React.useState(defaultChecked ?? false)
  const on = checked ?? own
  const change = (next: boolean) => { setOwn(next); onCheckedChange?.(next) }
  const Loaded = React.useSyncExternalStore(subscribe, () => glass, () => null)
  const [pressed, setPressed] = React.useState(false), [focused, setFocused] = React.useState(false)
  const [Shown, setShown] = React.useState<Glass | null>(null)
  // Latched while rendering: once swapped, a switch stays swapped.
  if (Loaded && !Shown && !pressed && !focused) setShown(() => Loaded)
  // A drag on the knob moves the knob, never the sheet around it.
  const shared = { "data-slot": "switch", "data-state": on ? "checked" : "unchecked", "data-sheet-no-swipe": "" }

  if (Shown) {
    // `name`, `value`, `required` and `asChild` belong to the form-aware Radix switch; no switch in the app uses them.
    const { name: _name, value: _value, required: _required, asChild: _asChild, ...rest } = props
    void _name; void _value; void _required; void _asChild
    return <Shown type="button" {...shared} checked={on} onCheckedChange={change} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onFocus={onFocus} onBlur={onBlur}
      className={cn("peer disabled:cursor-not-allowed disabled:opacity-50", className)} {...rest} />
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
