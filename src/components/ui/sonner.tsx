"use client"
import * as React from "react"
import { useSyncExternalStore } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, XIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useMediaQuery } from "@/hooks/use-media-query"
import { isKeyboardOpen } from "@/lib/sticky-save-bar"

/** Sonner switches to its full-width phone layout at this width; the position follows the same breakpoint. */
const phoneQuery = "(max-width: 600px)"
/** Below Tailwind's lg breakpoint the phone dock (page pills row and tab bar) stays at the bottom of the screen, tablets included. */
const dockQuery = "(max-width: 1023.98px)"
/** The dock's full height (8px top padding, 44px page pills row, 8px gap, 44px tab bar, 12px bottom padding) plus a 16px gap. */
const dockClearance = 132
/** Distance from the screen edge plus the device safe area (notch, home indicator), so a toast never sits under either. */
const edge = (gap: number, side: "top" | "right" | "bottom" | "left") => `calc(${gap}px + env(safe-area-inset-${side}, 0px))`

/** Phones: a dock is drawn on this screen, nothing is open over it (a sheet, a dialog, the dock's app grid) and the keyboard is not up. */
const dockInView = () => !document.querySelector(':is([role="dialog"], [role="alertdialog"])[data-state="open"], [data-app-dock-panel][data-expanded]')
  && !(window.visualViewport && isKeyboardOpen(window.innerHeight, window.visualViewport.height))
  && !!document.querySelector("[data-phone-dock]")?.getClientRects().length
/** A tall panel's title and close button, or a screen's top header bar, reach up to where a phone message sits: messages then start under them. */
const topClearance = () => {
  const panel = [...document.querySelectorAll(':is([role="dialog"], [role="alertdialog"])[data-state="open"]')].at(-1)
  if (panel) {
    const title = panel.querySelector('h1, h2, [data-slot$="title"]')?.getBoundingClientRect()
    return title && title.height && title.top < 140 ? Math.ceil(title.bottom) + 20 : 0
  }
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
function watchPage(changed: () => void) {
  const observer = new MutationObserver(changed)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state", "data-phone-dock", "data-expanded"] })
  window.visualViewport?.addEventListener("resize", changed)
  // A panel sliding in is measured again where it stops.
  const moved = ["animationend", "transitionend"] as const
  moved.forEach((name) => document.addEventListener(name, changed, true))
  return () => { observer.disconnect(); window.visualViewport?.removeEventListener("resize", changed); moved.forEach((name) => document.removeEventListener(name, changed, true)) }
}

/**
 * The one global toast outlet (mounted once in the root layout). All colors come from the theme tokens, so every palette and
 * light/dark mode inherits them; text is supplied by callers from the message catalogue (see `src/lib/toast.ts`).
 * Messages are announced politely and are never the only place an error appears next to a form field.
 * One position for the whole app: bottom right from 601px; on phones full width at the top, except on a screen with the phone dock, where it sits
 * above the dock as in the mockup. Without a dock the bottom holds sticky save bars, the chat composer and the keyboard, and with a sheet,
 * dialog or the app grid open it holds their buttons, so those stay at the top. Every position keeps the safe-area insets. Between 601px and lg the bottom-right
 * toast sits above the dock too.
 */
function Toaster({ ...props }: ToasterProps) {
  const t = useTranslations("ComponentsUiToaster")
  const phone = useMediaQuery(phoneQuery)
  const dock = useMediaQuery(dockQuery)
  const aboveDock = useSyncExternalStore(watchPage, dockInView, () => false)
  const clear = useSyncExternalStore(watchPage, topClearance, () => 0)
  return (
    <Sonner
      position={phone ? (aboveDock ? "bottom-center" : "top-center") : "bottom-right"}
      offset={{ top: edge(24, "top"), right: edge(24, "right"), bottom: edge(dock ? dockClearance : 24, "bottom"), left: edge(24, "left") }}
      mobileOffset={{ top: clear ? `${clear}px` : edge(16, "top"), right: edge(16, "right"), bottom: "calc(var(--phone-dock-space, 0px) + 12px + env(safe-area-inset-bottom, 0px))", left: edge(16, "left") }}
      duration={5000}
      visibleToasts={3}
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
