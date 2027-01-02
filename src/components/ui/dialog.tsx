"use client"
import { keepForToast } from "@/components/ui/keep-for-toast"
import { useTranslations } from "next-intl";

import * as React from "react"
import { useBackLayer } from "@/hooks/use-back-layer"
import { DiscardGuard, keepForOpeningPress, OpenedAt, useDiscardGuard, useOpenedAt } from "@/components/ui/discard-guard"
import { useSheetSwipe } from "@/components/ui/sheet-swipe"
import { cn } from "@/lib/utils"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"

/** Back (browser or Android) closes it before it leaves the page; `backCloses={false}` for a surface that keeps its own history entry. */
function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  backCloses,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root> & { backCloses?: boolean }) {
  const guard = React.useRef<(() => boolean) | null>(null)
  const layer = useBackLayer({ open, defaultOpen, onOpenChange, backCloses, mayClose: () => guard.current?.() ?? true })
  const openedAt = useOpenedAt(layer.open)
  return <DiscardGuard.Provider value={guard}><OpenedAt.Provider value={openedAt}><DialogPrimitive.Root data-slot="dialog" {...props} {...layer} /></OpenedAt.Provider></DiscardGuard.Provider>
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  busy = false,
  dirty,
  ref,
  onEscapeKeyDown,
  onInteractOutside,
  onClickCapture,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  /** Something is being saved, so the window cannot be dismissed. */
  busy?: boolean
  /** Whether closing would lose work. Left out, it is worked out from what was typed into its forms; `false` where the screen asks itself. */
  dirty?: boolean
}) {
  const t = useTranslations("ComponentsUiDialog");
  // Only what a sheet remembers of typing: a dialog is not swiped.
  const { ref: typedRef, changed } = useSheetSwipe(false, () => {})
  const { escape, mayLeave, click, question, closerRef, keepNode } = useDiscardGuard({ on: true, busy, dirty, changed })
  const openedAt = React.useContext(OpenedAt)
  const content = React.useCallback((element: HTMLDivElement | null) => {
    keepNode(element)
    typedRef(element)
    if (typeof ref === "function") ref(element)
    else if (ref) ref.current = element
  }, [typedRef, ref, keepNode])
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-form-look=""
        className={cn(
          "fixed top-[50%] left-[50%] z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto rounded-lg border bg-popover p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          className
        )}
        {...props}
        ref={content}
        onEscapeKeyDown={(event) => escape(event, onEscapeKeyDown)}
        onInteractOutside={(event) => { onInteractOutside?.(event); keepForToast(event); keepForOpeningPress(event, openedAt); if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}
        onClickCapture={(event) => { onClickCapture?.(event); click(event) }}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            data-sheet-dismiss=""
            className="absolute top-1 right-1 flex min-h-11 min-w-11 items-center justify-center rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">{t("close")}</span>
          </DialogPrimitive.Close>
        )}
        <DialogPrimitive.Close ref={closerRef} data-sheet-closer="" tabIndex={-1} aria-hidden="true" className="hidden" />
        {question}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  const t = useTranslations("ComponentsUiDialog");
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">{t("close")}</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
