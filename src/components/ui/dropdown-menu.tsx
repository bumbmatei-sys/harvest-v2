"use client"

import * as React from "react"
import { useBackLayer } from "@/hooks/use-back-layer"
import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { CheckIcon, ChevronRightIcon, CircleIcon, MinusIcon } from "lucide-react"
import { X } from "lucide-react"
import { DropdownMenu as DropdownMenuPrimitive } from "radix-ui"

/** On the unified phone a menu is a bottom sheet, so Back closes it like one; a desktop dropdown is left to Escape and outside clicks. */
const isMenuSheet = () => window.matchMedia("(max-width: 1023.98px)").matches && document.querySelector("[data-unified-phone]") !== null

function DropdownMenu({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  const layer = useBackLayer({ open, defaultOpen, onOpenChange, backCloses: isMenuSheet })
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" {...props} {...layer} />
}

function DropdownMenuPortal({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>) {
  return (
    <DropdownMenuPrimitive.Portal data-slot="dropdown-menu-portal" {...props} />
  )
}

/** The name of the control last pressed to open a menu: iPhones do not focus a tapped button, so the focused element cannot title the phone sheet. */
let pressed = ""

function DropdownMenuTrigger({
  onPointerDown,
  onKeyDown,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  const remember = (element: Element) => { pressed = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "" }
  return (
    <DropdownMenuPrimitive.Trigger
      data-slot="dropdown-menu-trigger"
      onPointerDown={(event) => { remember(event.currentTarget); onPointerDown?.(event) }}
      onKeyDown={(event) => { remember(event.currentTarget); onKeyDown?.(event) }}
      {...props}
    />
  )
}

/**
 * On the unified phone (below 1024px, inside `[data-unified-phone]`) every menu opens as the shared bottom sheet (founder, 19 Dec 2026): the same handle, title row with a
 * close button, 49px rows and shaded backdrop as `PhoneSheet` (phone-sheet.tsx). The earlier menus and the desktop keep the dropdown. `sheet={false}` keeps a dropdown
 * (the bottom bar's hold menu is positioned by its slide gesture). The title is `sheetTitle`, else the accessible name of the control that opened the menu.
 */
// Decided at the first render of the open menu (the content mounts only after it opens, in the browser), so it never swaps trees mid-open (a non-modal menu would dismiss on the remount).
function useMenuSheet(enabled: boolean) {
  const [sheet] = React.useState(() => enabled && typeof window !== "undefined" && window.matchMedia("(max-width: 1023.98px)").matches && document.querySelector("[data-unified-phone]") !== null)
  return sheet
}

const closeSheet = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))

function DropdownMenuContent({
  className,
  sideOffset = 4,
  container,
  sheet = true,
  sheetTitle,
  sheetSubtitle,
  cards = false,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & {
  container?: React.ComponentProps<typeof DropdownMenuPrimitive.Portal>["container"]
  sheet?: boolean
  sheetTitle?: string
  sheetSubtitle?: string
  /** Phone sheet: each `DropdownMenuGroup` is a soft card of 52px rows with lines between. */
  cards?: boolean
}) {
  const asSheet = useMenuSheet(sheet)
  const pressedInside = React.useRef(false)
  // The sheet (and its shaded backdrop) appears under the finger that opened it. The browser makes a click from that same touch on whatever is there now:
  // only a press that began on the sheet or its backdrop may click them. A click with no pointer behind it (keyboard, Radix's own) has detail 0.
  const armed = React.useRef(false)
  // Each time the sheet appears it starts unarmed: this component stays mounted between openings.
  const opened = React.useCallback((node: HTMLDivElement | null) => { if (node) armed.current = false }, [])
  const t = useTranslations("ComponentsAppShell")
  // The opener is still focused when the content first renders: its name titles the sheet.
  const [opener] = React.useState(() => (typeof document === "undefined" ? "" : document.activeElement?.getAttribute("aria-label") || pressed))
  if (asSheet) {
    const title = sheetTitle || opener || t("phoneMoreActions")
    return (
      <DropdownMenuPrimitive.Portal container={container}>
        <DropdownMenuPrimitive.Content
          data-slot="dropdown-menu-content"
          data-sheet-menu=""
          data-cards={cards ? "" : undefined}
          sideOffset={sideOffset}
          collisionPadding={0}
          role="presentation"
          aria-orientation={undefined}
          className="z-50 w-full border-0 bg-transparent p-0 shadow-none outline-none" // the popover sizing passed for the dropdown does not apply to the sheet
          {...props}
        >
          <div ref={opened} className="contents" onPointerDownCapture={() => { armed.current = true }}
            onClickCapture={(event) => { if (!armed.current && event.detail !== 0) { event.preventDefault(); event.stopPropagation() } }}>
          {/* The shaded backdrop is a fixed child behind the sheet: it exists only while the menu is open, and a tap on it closes the sheet without reaching the page underneath. */}
          <div aria-hidden="true" data-slot="phone-sheet-overlay" onClick={closeSheet} className="fixed inset-0 -z-10 bg-[var(--hv-shade)] backdrop-blur-[3px]" />
          <div
            // The sheet appears under the finger that opened it: releasing that press (one that began outside the sheet) must not choose the row beneath it.
            onPointerDownCapture={() => { pressedInside.current = true }}
            onPointerUpCapture={(event) => { if (!pressedInside.current) event.stopPropagation(); pressedInside.current = false }}
            className="relative z-0 max-h-[88dvh] overflow-x-hidden overflow-y-auto rounded-t-[23px] border border-b-0 border-[var(--hv-sheet-line)] bg-[var(--hv-sheet)] px-4 pt-2.5 pb-[calc(24px+env(safe-area-inset-bottom))] text-popover-foreground">
            <div aria-hidden="true" className="mx-auto mb-[13px] h-1 w-[34px] rounded-[5px] bg-[var(--hv-handle)]" />
            <div data-sheet-title="" className="mb-3.5 grid grid-cols-[44px_1fr_44px] items-center gap-2">
              <span aria-hidden="true" />
              <div className="min-w-0 text-center"><p className="truncate text-xl font-[650] tracking-[-0.55px]">{title}</p>{sheetSubtitle && <p className="text-muted-foreground truncate text-xs">{sheetSubtitle}</p>}</div>
              <button type="button" aria-label={t("phoneBack")} onClick={closeSheet}
                className="relative flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close)] hover:bg-[var(--hv-icon-hover)]"><X aria-hidden="true" className="size-5" /></span></button>
            </div>
            {/* Only the rows are the menu: the title and close button sit beside it, so the menu's children stay menu items. */}
            <div role="menu" aria-orientation="vertical" aria-label={title} data-sheet-items="">{children}</div>
          </div>
          </div>
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    )
  }
  return (
    <DropdownMenuPrimitive.Portal container={container}>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          className
        )}
        {...props}
      >
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  )
}

function DropdownMenuGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return (
    <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />
  )
}

function DropdownMenuItem({
  className,
  inset,
  variant = "default",
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  inset?: boolean
  variant?: "default" | "destructive"
}) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-inset={inset}
      data-variant={variant}
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[inset]:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground data-[variant=destructive]:*:[svg]:text-destructive!",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuCheckboxItem({
  className,
  children,
  checked,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem>) {
  return (
    <DropdownMenuPrimitive.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      checked={checked}
      {...props}
    >
      <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          {/* Mixed (some of what is chosen): a dash, not a tick. */}
          {checked === "indeterminate" ? <MinusIcon className="size-4" /> : <CheckIcon className="size-4" />}
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.CheckboxItem>
  )
}

function DropdownMenuRadioGroup({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioGroup>) {
  return (
    <DropdownMenuPrimitive.RadioGroup
      data-slot="dropdown-menu-radio-group"
      {...props}
    />
  )
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.RadioItem>) {
  return (
    <DropdownMenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(
        "relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-2 pl-8 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
        <DropdownMenuPrimitive.ItemIndicator>
          <CircleIcon className="size-2 fill-current" />
        </DropdownMenuPrimitive.ItemIndicator>
      </span>
      {children}
    </DropdownMenuPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Label> & {
  inset?: boolean
}) {
  return (
    <DropdownMenuPrimitive.Label
      data-slot="dropdown-menu-label"
      data-inset={inset}
      className={cn(
        "px-2 py-1.5 text-sm font-medium data-[inset]:pl-8",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({
  className,
  ...props
}: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn(
        "ml-auto text-xs tracking-widest text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function DropdownMenuSub({
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Sub>) {
  return <DropdownMenuPrimitive.Sub data-slot="dropdown-menu-sub" {...props} />
}

function DropdownMenuSubTrigger({
  className,
  inset,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubTrigger> & {
  inset?: boolean
}) {
  return (
    <DropdownMenuPrimitive.SubTrigger
      data-slot="dropdown-menu-sub-trigger"
      data-inset={inset}
      className={cn(
        "flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-[inset]:pl-8 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        className
      )}
      {...props}
    >
      {children}
      <ChevronRightIcon className="ml-auto size-4" />
    </DropdownMenuPrimitive.SubTrigger>
  )
}

function DropdownMenuSubContent({
  className,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.SubContent>) {
  return (
    <DropdownMenuPrimitive.SubContent
      data-slot="dropdown-menu-sub-content"
      className={cn(
        "z-50 min-w-[8rem] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-lg data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
        className
      )}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuPortal,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
}
