"use client"
import * as React from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, XIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useMediaQuery } from "@/hooks/use-media-query"

/** Sonner switches to its full-width phone layout at this width; the position follows the same breakpoint. */
const phoneQuery = "(max-width: 600px)"
/** Below Tailwind's lg breakpoint the phone dock (page pills row and tab bar) stays at the bottom of the screen, tablets included. */
const dockQuery = "(max-width: 1023.98px)"
/** The dock's full height (8px top padding, 44px page pills row, 8px gap, 44px tab bar, 12px bottom padding) plus a 16px gap. */
const dockClearance = 132
/** Distance from the screen edge plus the device safe area (notch, home indicator), so a toast never sits under either. */
const edge = (gap: number, side: "top" | "right" | "bottom" | "left") => `calc(${gap}px + env(safe-area-inset-${side}, 0px))`

/**
 * The one global toast outlet (mounted once in the root layout). All colors come from the theme tokens, so every palette and
 * light/dark mode inherits them; text is supplied by callers from the message catalogue (see `src/lib/toast.ts`).
 * Messages are announced politely and are never the only place an error appears next to a form field.
 * One position for the whole app: bottom right from 601px; on phones full width at the top, clear of the bottom navigation, sticky save
 * bars, the chat composer and the on-screen keyboard. Both keep the safe-area insets. Between 601px and lg the bottom-right toast sits above
 * the phone dock, so neither the toast nor its 44px close button covers the dock's pills.
 */
function Toaster({ ...props }: ToasterProps) {
  const t = useTranslations("ComponentsUiToaster")
  const phone = useMediaQuery(phoneQuery)
  const dock = useMediaQuery(dockQuery)
  return (
    <Sonner
      position={phone ? "top-center" : "bottom-right"}
      offset={{ top: edge(24, "top"), right: edge(24, "right"), bottom: edge(dock ? dockClearance : 24, "bottom"), left: edge(24, "left") }}
      mobileOffset={{ top: edge(16, "top"), right: edge(16, "right"), bottom: edge(16, "bottom"), left: edge(16, "left") }}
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
          // On phones the 44px close button sits at the end of the toast, not over its icon.
          toast: "!shadow-lg !font-sans !text-sm !gap-3 max-lg:!pe-14",
          title: "!font-medium !text-popover-foreground",
          description: "!text-muted-foreground",
          // Action targets are 44px on phones, like every Harvest button.
          actionButton: "!inline-flex !h-11 !items-center !rounded-md !bg-primary !px-3 !text-sm !font-medium !text-primary-foreground lg:!h-9",
          closeButton: "!size-11 !border-border !bg-popover !text-popover-foreground max-lg:![left:auto] max-lg:![right:4px] max-lg:![top:50%] max-lg:![transform:translateY(-50%)] max-lg:!border-0 lg:!size-6",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
