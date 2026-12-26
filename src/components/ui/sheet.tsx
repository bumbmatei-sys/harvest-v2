"use client"
import { keepForToast } from "@/components/ui/keep-for-toast"
import { useTranslations } from "next-intl";

import * as React from "react"
import { useBackLayer } from "@/hooks/use-back-layer"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { useSheetSwipe } from "@/components/ui/sheet-swipe"
import { cn } from "@/lib/utils"
import { XIcon } from "lucide-react"
import { Dialog as SheetPrimitive } from "radix-ui"

/** What a sheet's content tells its root: whether it may be left without asking about unsaved work. */
const SheetGuard = React.createContext<React.RefObject<(() => boolean) | null> | null>(null)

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
  return <SheetGuard.Provider value={guard}><SheetPrimitive.Root data-slot="sheet" {...props} {...layer} /></SheetGuard.Provider>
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

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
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
  /** Bottom sheets only: something is being saved, so the sheet cannot be dismissed. */
  busy?: boolean
  /** Bottom sheets only: whether closing would lose work. Left out, the sheet works it out from what was typed into its forms. */
  dirty?: boolean
}) {
  const t = useTranslations("ComponentsUiSheet");
  const bottom = side === "bottom"
  const [asking, setAsking] = React.useState(false)
  const closer = React.useRef<HTMLButtonElement>(null)
  const node = React.useRef<HTMLDivElement | null>(null), back = React.useRef<HTMLElement | null>(null), sized = React.useRef<ResizeObserver | null>(null)
  const keepHeight = bottom && !fit
  const { ref: swipeRef, changed, swipe } = useSheetSwipe(bottom, () => {
    if (mayLeave()) swipe.current?.slideOut(() => closer.current?.click())
    else swipe.current?.back()
  })
  /** Every way of dismissing a bottom sheet asks this first: the X, the backdrop, Escape and the swipe. */
  function mayLeave() {
    if (!bottom) return true
    if (busy) return false
    if (!(dirty ?? changed())) return true
    // "Keep editing" returns to where the person was in the sheet.
    const sheet = node.current, active = document.activeElement
    back.current = sheet && active instanceof HTMLElement && sheet.contains(active) ? active : sheet
    setAsking(true)
    return false
  }
  const guard = React.useContext(SheetGuard)
  React.useEffect(() => {
    if (!guard) return
    guard.current = mayLeave
    return () => { guard.current = null }
  })
  const content = React.useCallback((element: HTMLDivElement | null) => {
    node.current = element
    swipeRef(element)
    sized.current?.disconnect()
    // Once open it only grows (never past the room a keyboard leaves, see --sheet-room): an error, a longer text or a shorter list never makes it jump down under the person's finger.
    if (element && keepHeight && window.matchMedia("(max-width: 1023.98px)").matches) {
      let tallest = 0
      sized.current = new ResizeObserver(() => {
        if (element.offsetHeight <= tallest) return
        tallest = element.offsetHeight
        element.style.minHeight = `min(${tallest}px, 80dvh, var(--sheet-room, 100dvh))`
      })
      sized.current.observe(element)
    }
    if (typeof ref === "function") ref(element)
    else if (ref) ref.current = element
  }, [swipeRef, ref, keepHeight])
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
        onEscapeKeyDown={(event) => {
          // The sheet hears Escape even while the question is open over it: there it means "keep editing".
          if (asking) { event.preventDefault(); setAsking(false); return }
          // The same for a question that something inside asked ("Remove the cover?"): Escape answers it with its own Cancel and the sheet stays.
          const own = node.current
          const over = own && [...document.querySelectorAll<HTMLElement>('[role="alertdialog"][data-state="open"]')].find((dialog) => !dialog.contains(own) && !!(own.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING))
          if (over) { event.preventDefault(); over.querySelector<HTMLElement>('[data-slot="alert-dialog-cancel"]')?.click(); return }
          onEscapeKeyDown?.(event); if (!event.defaultPrevented && !mayLeave()) event.preventDefault()
        }}
        onInteractOutside={(event) => { onInteractOutside?.(event); keepForToast(event); if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}
        onClickCapture={(event) => {
          onClickCapture?.(event)
          // React bubbles clicks out of portals too: only ones inside this sheet count.
          if (event.currentTarget.contains(event.target as Node) && (event.target as Element).closest("[data-sheet-dismiss]") && !mayLeave()) { event.preventDefault(); event.stopPropagation() }
        }}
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
        {bottom && (
          <>
            <SheetPrimitive.Close ref={closer} data-sheet-closer="" tabIndex={-1} aria-hidden="true" className="hidden" />
            <ConfirmDialog open={asking} onOpenChange={setAsking} title={t("discardTitle")} description={t("discardBody")} confirmLabel={t("discard")} cancelLabel={t("keepEditing")}
              returnFocusRef={back} onConfirm={() => { back.current = null; closer.current?.click() }} />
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
