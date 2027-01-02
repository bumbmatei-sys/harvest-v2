"use client"
import { keepForToast } from "@/components/ui/keep-for-toast"
import { useTranslations } from "next-intl";

import * as React from "react"
import { useBackLayer } from "@/hooks/use-back-layer"
import { DiscardGuard, useDiscardGuard } from "@/components/ui/discard-guard"
import { useSheetSwipe } from "@/components/ui/sheet-swipe"
import { cn } from "@/lib/utils"
import { XIcon } from "lucide-react"
import { Dialog as SheetPrimitive } from "radix-ui"

/** Back (browser or Android) closes it before it leaves the page; `backCloses={false}` for a surface that keeps its own history entry. */
function Sheet({
  open,
  defaultOpen,
  onOpenChange,
  backCloses,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Root> & { backCloses?: boolean }) {
  const guard = React.useRef<(() => boolean) | null>(null)
  const layer = useBackLayer({ open, defaultOpen, onOpenChange, backCloses, mayClose: () => guard.current?.() ?? true })
  return <DiscardGuard.Provider value={guard}><SheetPrimitive.Root data-slot="sheet" {...props} {...layer} /></DiscardGuard.Provider>
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Portal>) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />
}

/**
 * It leaves exactly as fast as the content (here and in Dialog and AlertDialog). When it was gone first, a press on the button under it reopened a window
 * still on its way out: the new backdrop then lay over it, or the same press closed it again. A content with its own closing speed passes it here too.
 */
function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

/** Per-side layout with safe-area padding on the screen edges each side touches (edge to edge); the bottom side is a phone-first sheet with a height cap and rounded top. */
const sheetSideClasses = {
  right:
    "inset-y-0 right-0 h-full w-3/4 border-l pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right sm:max-w-sm",
  left:
    "inset-y-0 left-0 h-full w-3/4 border-r pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm",
  top:
    "inset-x-0 top-0 h-auto border-b pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] data-[state=closed]:slide-out-to-top data-[state=open]:slide-in-from-top",
  bottom:
    "inset-x-0 bottom-0 h-auto max-h-[85dvh] overflow-y-auto rounded-t-xl border-t pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom",
} as const

function SheetContent({
  className,
  children,
  side = "right",
  showCloseButton = true,
  showHandle = true,
  overlayClassName,
  fit = false,
  busy = false,
  dirty,
  ref,
  onEscapeKeyDown,
  onInteractOutside,
  onClickCapture,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: "top" | "right" | "bottom" | "left"
  showCloseButton?: boolean
  /** Bottom sheets only: the grab handle shown above the content. */
  showHandle?: boolean
  /** Restyles the backdrop (the phone sheets dim the page more and blur it). */
  overlayClassName?: string
  /** Bottom sheets only: as tall as its content (a short menu of a few rows). Otherwise a bottom sheet opens at 80% of the screen. */
  fit?: boolean
  /** Bottom sheets and side panels: something is being saved, so it cannot be dismissed. */
  busy?: boolean
  /** Bottom sheets and side panels: whether closing would lose work. Left out, it is worked out from what was typed into its forms. */
  dirty?: boolean
}) {
  const t = useTranslations("ComponentsUiSheet");
  const bottom = side === "bottom"
  const sized = React.useRef<ResizeObserver | null>(null)
  const keepHeight = bottom && !fit
  const awayRef = React.useRef<() => void>(() => {})
  const { ref: swipeRef, changed, swipe } = useSheetSwipe(bottom, () => awayRef.current())
  // The left sheet is the menu and the top one a notice: neither holds a form.
  const { mayLeave, escape, click, question, closerRef, keepNode } = useDiscardGuard({ on: bottom || side === "right", busy, dirty, changed })
  React.useEffect(() => {
    awayRef.current = () => {
      if (mayLeave()) swipe.current?.slideOut(() => closerRef.current?.click())
      else swipe.current?.back()
    }
  })
  const content = React.useCallback((element: HTMLDivElement | null) => {
    keepNode(element)
    swipeRef(element)
    sized.current?.disconnect()
    // Once open it only grows (never past the room a keyboard leaves, see --sheet-room): an error, a longer text or a shorter list never makes it jump down under the person's finger.
    if (element && keepHeight) {
      const mobile = window.matchMedia("(max-width: 1023.98px)");
      let tallest = 0
      sized.current = new ResizeObserver(() => {
        if (!mobile.matches) {
          tallest = 0
          element.style.minHeight = ""
          return
        }
        if (element.offsetHeight <= tallest) return
        tallest = element.offsetHeight
        element.style.minHeight = `min(${tallest}px, 80dvh, var(--sheet-room, 100dvh))`
      })
      sized.current.observe(element)
    }
    if (typeof ref === "function") ref(element)
    else if (ref) ref.current = element
  }, [swipeRef, ref, keepHeight, keepNode])
  return (
    <SheetPortal>
      <SheetOverlay className={overlayClassName} />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        // Drawers and side panels hold forms; a left sheet is the menu.
        data-form-look={side === "bottom" || side === "right" ? "" : undefined}
        className={cn(
          "fixed z-50 flex flex-col gap-4 bg-popover shadow-lg transition ease-in-out data-[state=closed]:animate-out data-[state=closed]:duration-300 data-[state=open]:animate-in data-[state=open]:duration-500",
          sheetSideClasses[side],
          // Phones and tablets only: a bottom sheet on a desktop keeps its own size.
          // Founder, 23 Dec 2026: as tall as the content, up to 80%. What is searched, picked from or filtered can grow and stays at 80%.
          bottom && "max-lg:max-h-[80dvh]",
          bottom && !fit && "max-lg:data-[sheet-tall]:h-[80dvh] max-lg:has-[:is(input[type=search],[role=listbox],[data-slot=command],[data-sheet-tall])]:h-[80dvh]",
          bottom && "overscroll-contain",
          className
        )}
        {...props}
        ref={content}
        onEscapeKeyDown={(event) => escape(event, onEscapeKeyDown)}
        onInteractOutside={(event) => { onInteractOutside?.(event); keepForToast(event); if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}
        onClickCapture={(event) => { onClickCapture?.(event); click(event) }}
      >
        {side === "bottom" && showHandle && (
          <div data-slot="sheet-handle" aria-hidden="true" className="mx-auto -mb-2 mt-2 h-1.5 w-12 shrink-0 rounded-full bg-border" />
        )}
        {children}
        {showCloseButton && (
          <SheetPrimitive.Close data-sheet-dismiss="" className={cn(
            "absolute top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-secondary",
            // Bottom sheets are phone-first: 44px target below 1024px.
            side === "bottom" && "top-2 right-[calc(0.5rem+env(safe-area-inset-right))] flex size-11 items-center justify-center rounded-md lg:size-8"
          )}>
            <XIcon className="size-4" />
            <span className="sr-only">{t("close")}</span>
          </SheetPrimitive.Close>
        )}
        {(bottom || side === "right") && (
          <>
            <SheetPrimitive.Close ref={closerRef} data-sheet-closer="" tabIndex={-1} aria-hidden="true" className="hidden" />
            {question}
          </>
        )}
      </SheetPrimitive.Content>
    </SheetPortal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-1.5 p-4", className)}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  )
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-semibold text-foreground", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  sheetSideClasses,
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
}
