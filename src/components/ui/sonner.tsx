"use client"
import * as React from "react"
import { useSyncExternalStore } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, XIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useMediaQuery } from "@/hooks/use-media-query"
import { isKeyboardOpen } from "@/lib/sticky-save-bar"
import { usePathname } from "next/navigation"
import { notify } from "@/lib/toast"

/** Sonner switches to its full-width phone layout at this width; the position follows the same breakpoint. */
const phoneQuery = "(max-width: 600px)"
/** Below Tailwind's lg breakpoint the phone dock (page pills row and tab bar) stays at the bottom of the screen, tablets included. */
const dockQuery = "(max-width: 1023.98px)"
/** The dock's full height (8px top padding, 44px page pills row, 8px gap, 44px tab bar, 12px bottom padding) plus a 16px gap. */
const dockClearance = 132
/** Distance from the screen edge plus the device safe area (notch, home indicator), so a toast never sits under either. */
const edge = (gap: number, side: "top" | "right" | "bottom" | "left") => `calc(${gap}px + env(safe-area-inset-${side}, 0px))`

/** The open dialog, drawer, menu or list, if any. While one is open a phone message is drawn from the top, so it does not lie over what can be pressed in it. */
const openDialog = () => [...document.querySelectorAll(':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])[data-state="open"]')].at(-1)
const pressable = 'a[href], button, input, textarea, select, label, [role="button"], [role="option"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="radio"], [role="tab"]'
/** Below a tall panel's title, the first place from the top where the message lies over none of the panel's controls. */
const insidePanel = (panel: Element) => {
  const height = document.querySelector<HTMLElement>("[data-sonner-toast]")?.offsetHeight || 64
  // A sheet that leaves the message room above itself: it goes to the top of the screen, over the dimmed page.
  if (panel.getBoundingClientRect().top >= height + 24) return 0
  // Under the panel's head: its title and its close button, which a long message must not fall back onto either.
  const head = [...panel.querySelectorAll('h1, h2, [data-slot$="title"], [data-sheet-dismiss], [data-slot="dialog-close"]')].map((part) => part.getBoundingClientRect()).filter((box) => box.height > 1 && box.top < 140)
  const start = head.length ? Math.ceil(Math.max(...head.map((box) => box.bottom))) + 12 : 16
  let top = start
  for (const box of [...panel.querySelectorAll(pressable)].map((control) => control.getBoundingClientRect()).filter((box) => box.width && box.height).sort((a, b) => a.top - b.top))
    if (box.bottom > top - 4 && box.top < top + height + 4) top = Math.ceil(box.bottom) + 8
  return top + height <= window.innerHeight - 8 ? top : start
}

/** A screen's top header bar reaches up to where a phone message sits: messages then start under it. */
const topClearance = () => {
  const panel = openDialog()
  if (panel) return insidePanel(panel)
  let bottom = 0
  for (const header of document.querySelectorAll('header, .phone-header-curve, [data-testid="phone-detail-header"]')) {
    const rect = header.getBoundingClientRect()
    if (!rect.height || rect.top >= 140 || rect.bottom <= 0 || getComputedStyle(header).visibility === "hidden") continue
    for (const control of header.querySelectorAll("a, button")) {
      const box = control.getBoundingClientRect()
      if (box.height > 0 && box.width > 0 && box.top < 140 && box.bottom > 0) bottom = Math.max(bottom, box.bottom)
    }
  }
  return bottom ? Math.ceil(bottom) + 12 : 0
}
/** The height of the keyboard over the page (0 while it is away). */
const keyboardHeight = () => {
  const view = window.visualViewport
  return view && isKeyboardOpen(window.innerHeight, view.height) ? Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)) : 0
}
const openPanels = ':is([role="dialog"], [role="alertdialog"])[data-state="open"], [data-app-dock-panel][data-expanded]'
const scrolls = (element: Element, style: CSSStyleDeclaration) => /auto|scroll/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1
/**
 * What a control holds of the bottom of the screen: the pinned bar it stands in, or itself when it is in the footer of a screen or sheet. Nothing
 * when it scrolls with its page: a message must not move under the finger as rows pass.
 */
function heldBy(control: Element, screen: number, panel: Element | undefined) {
  const box = control.getBoundingClientRect(), foot = box.bottom >= screen - 80 ? box : null
  for (let element: Element | null = control; element && element !== document.body; element = element.parentElement) {
    const style = getComputedStyle(element), pinned = style.position === "fixed" || style.position === "sticky"
    if (pinned && element !== panel) {
      const bar = element.getBoundingClientRect()
      // A whole-screen layer is not a bar.
      if (bar.height < screen / 2) return bar
    }
    if (element !== control && scrolls(element, style)) return null
    if (style.position === "fixed") return foot
  }
  const page = document.scrollingElement
  return page && page.scrollHeight > page.clientHeight + 1 ? null : foot
}
/** The field being typed in, if any. */
const typedIn = () => document.activeElement?.matches('input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"], [type="file"]), textarea, [contenteditable="true"]') ? document.activeElement : null
/**
 * Phones: how much of the bottom of the screen, above the keyboard, is taken by the dock, a save or action bar, a footer's buttons or the field being
 * typed in. The message starts above all of it. Measured only while a message is shown.
 */
const bottomTaken = () => {
  const message = (document.querySelector<HTMLElement>('[data-sonner-toast][data-front="true"]') ?? document.querySelector<HTMLElement>("[data-sonner-toast]"))
  if (!message) return 0
  const screen = window.innerHeight - keyboardHeight()
  const panel = [...document.querySelectorAll(openPanels)].at(-1)
  // The dock's open app grid is one block: a message goes above all of it.
  if (panel?.matches("[data-app-dock-panel]")) return Math.max(0, Math.ceil(screen - panel.getBoundingClientRect().top))
  const bars: { top: number; bottom: number }[] = []
  for (const control of (panel ?? document.body).querySelectorAll("a[href], button, input, textarea, select")) {
    if (control.closest("[data-sonner-toaster]")) continue
    const box = control.getBoundingClientRect()
    if (!box.width || !box.height || box.top >= screen || box.bottom < screen / 2 || getComputedStyle(control).visibility === "hidden") continue
    const bar = heldBy(control, screen, panel)
    if (bar) bars.push(bar)
  }
  // From the bottom up: a bar counts while it stands on the screen's edge or on the bar below it.
  let taken = 0
  for (const bar of bars.sort((a, b) => b.bottom - a.bottom)) if (bar.bottom >= screen - taken - 60) taken = Math.max(taken, Math.ceil(screen - bar.top))
  const field = typedIn()?.getBoundingClientRect()
  if (field && field.top < screen - taken - 8 && field.bottom > screen - taken - 8 - message.offsetHeight) taken = Math.ceil(screen - field.top)
  return taken
}
function watchPage(changed: () => void) {
  const observer = new MutationObserver(changed)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "data-phone-dock", "data-expanded"] })
  window.visualViewport?.addEventListener("resize", changed)
  // A sticky bar moves with the page.
  document.addEventListener("scroll", changed, { capture: true, passive: true })
  // Typing begins and ends.
  const focus = ["focusin", "focusout"] as const
  focus.forEach((name) => document.addEventListener(name, changed))
  // A panel sliding in is measured again where it stops.
  const moved = ["animationend", "transitionend"] as const
  moved.forEach((name) => document.addEventListener(name, changed, true))
  return () => { observer.disconnect(); window.visualViewport?.removeEventListener("resize", changed); document.removeEventListener("scroll", changed, true); focus.forEach((name) => document.removeEventListener(name, changed)); moved.forEach((name) => document.removeEventListener(name, changed, true)) }
}

/**
 * The one global toast outlet (mounted once in the root layout). All colors come from the theme tokens, so every palette and
 * light/dark mode inherits them; text is supplied by callers from the message catalogue (see `src/lib/toast.ts`).
 * Messages are announced politely and are never the only place an error appears next to a form field.
 * On phones (founder, 30 Dec 2026): one compact message at the bottom center, above the keyboard, the dock and whatever else holds the bottom
 * (save and action bars), so it never covers the header.
 * Added to that rule: while a dialog, drawer, menu or list is open, or with no room at the bottom, it is drawn from the top, over none of that panel's
 * controls, whichever came first.
 * From 601px: bottom right, above the dock below lg. Every position keeps the safe-area insets.
 */
function Toaster({ ...props }: ToasterProps) {
  const t = useTranslations("ComponentsUiToaster")
  const phone = useMediaQuery(phoneQuery)
  const dock = useMediaQuery(dockQuery)
  const taken = useSyncExternalStore(watchPage, bottomTaken, () => 0)
  const keyboard = useSyncExternalStore(watchPage, keyboardHeight, () => 0)
  const room = useSyncExternalStore(watchPage, () => window.innerHeight - keyboardHeight() - bottomTaken() > 200, () => true)
  const dialog = useSyncExternalStore(watchPage, () => Boolean(openDialog()), () => false)
  const path = usePathname()
  React.useEffect(() => { if (path) notify.leftPage(path) }, [path])
  const clear = useSyncExternalStore(watchPage, topClearance, () => 0)
  return (
    <Sonner
      position={phone ? (room && !dialog ? "bottom-center" : "top-center") : "bottom-right"}
      offset={{ top: edge(24, "top"), right: edge(24, "right"), bottom: dock && keyboard ? `${keyboard + Math.max(taken, 16) + 8}px` : edge(dock ? dockClearance : 24, "bottom"), left: edge(24, "left") }}
      mobileOffset={{ top: clear ? `${clear}px` : edge(16, "top"), right: edge(16, "right"), bottom: taken ? `${keyboard + taken + 8}px` : `calc(${keyboard + 12}px + env(safe-area-inset-bottom, 0px))`, left: edge(16, "left") }}
      duration={5000}
      // One on a phone: an older one behind would show as an empty card. It comes back when the newer one is gone.
      visibleToasts={phone ? 1 : 3}
      closeButton
      containerAriaLabel={t("notifications")}
      hotkey={["altKey", "KeyT"]}
      icons={{
        success: <CircleCheckIcon aria-hidden="true" className="size-4 text-success" />,
        error: <CircleAlertIcon aria-hidden="true" className="size-4 text-destructive" />,
        info: <InfoIcon aria-hidden="true" className="size-4 text-muted-foreground" />,
        close: <XIcon aria-hidden="true" className="size-3.5" />,
      }}
      style={{
        "--normal-bg": "var(--popover)",
        "--normal-text": "var(--popover-foreground)",
        "--normal-border": "var(--border)",
        "--border-radius": "var(--radius)",
      } as React.CSSProperties}
      toastOptions={{
        closeButtonAriaLabel: t("close"),
        classNames: {
          // Below lg the close button is a plain 44px X inside the message at its end: nothing hangs outside it over the header's back button.
          toast: "!shadow-lg !font-sans !text-sm !gap-3",
          content: "max-lg:!flex-1 max-lg:!min-w-0",
          title: "!font-medium !text-popover-foreground",
          description: "!text-muted-foreground",
          // Action targets are 44px on phones, like every Harvest button.
          actionButton: "!inline-flex !h-11 !items-center !rounded-md !bg-primary !px-3 !text-sm !font-medium !text-primary-foreground lg:!h-9",
          closeButton: "!size-11 !text-popover-foreground max-lg:!static max-lg:!order-last max-lg:!-my-3 max-lg:!-me-3 max-lg:!ms-auto max-lg:!shrink-0 max-lg:!transform-none max-lg:!border-0 max-lg:!bg-transparent lg:!size-6 lg:!border-border lg:!bg-popover",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
