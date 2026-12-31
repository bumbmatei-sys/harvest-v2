"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ellipsis, Pin, PinOff, Plus, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { EarlyTap } from "@/components/early-tap";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { usePins } from "./pin-store";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "./phone-sheet";

/** One action of a list screen's ••• sheet, as data: a link (`href`) or a handler, with an icon and, for a choice, whether it is the chosen one. */
export type PhoneAction = { id: string; label: string; icon?: LucideIcon; href?: string; external?: boolean; onSelect?: () => void; checked?: boolean; destructive?: boolean; hidden?: boolean };

/** The heading of a filter sheet's second group: what is there besides filters and sorting. */
export function PhoneMoreGroup() {
  return <p data-phone-more-group="" className="pt-4 pb-1 text-xs font-medium text-muted-foreground">{useTranslations("ComponentsAppShell")("phoneMoreGroup")}</p>;
}

/**
 * The list header's ••• as the reference's bottom sheet, titled with the page name (founder's People reference, 18 Dec 2026): the screen's add first (it runs the
 * list header's own add button, which stays the one source of the create dialog), then the screen's other actions given as
 * `actions` data or, for screens that already render rows of their own, as `children`. Drawn only with the unified menu.
 */
export function PhoneMoreSheet({ title, label, actions = [], children, className, pin, round = false, filter = false, active = false }: { title: string; /** The button's accessible name (default: More actions). */ label?: string; actions?: readonly PhoneAction[]; children?: React.ReactNode; className?: string;
  /** Beside Back in the page header: the same round white button. */ round?: boolean;
  /** The sheet holds the list's filters or sorting: its button is the filter icon, named "Filters" (founder, 30 Dec 2026). */ filter?: boolean;
  /** With `filter`: a filter is set or the order was changed, so the button shows it and says so. */ active?: boolean;
  /** The tool's app id: the sheet ends with Pin to Home, or Unpin, while the ministry dock can open that app. */ pin?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState<HTMLElement | null>(null);
  const Face = filter ? SlidersHorizontal : Ellipsis, name = label ?? t(!filter ? "phoneMoreActions" : active ? "phoneFiltersOn" : "phoneFilters");
  const pins = usePins(), pinnable = pin && pins?.openable.includes(pin) ? { on: pins.pinned.includes(pin), toggle: () => pins.toggle(pin) } : null;
  return <PhoneSheet open={open} onOpenChange={(value) => { setOpen(value); setAdd(value ? document.querySelector<HTMLElement>("main [data-phone-list-head] [data-list-add]") : null); }}>
    <EarlyTap><PhoneSheetTrigger asChild>{round
      ? <PhoneRoundButton label={name} data-phone-more data-active={filter ? active : undefined} className={cn("hidden max-lg:[[data-unified-phone]_&]:flex lg:hidden", className)}><Face aria-hidden="true" className="size-5" /></PhoneRoundButton>
      : <Button type="button" variant="secondary" size="icon" aria-label={name} data-phone-more data-active={filter ? active : undefined} className={cn("hidden size-11 rounded-[13px] max-lg:[[data-unified-phone]_&]:flex lg:hidden", className)}><Face aria-hidden="true" className="size-5" /></Button>}</PhoneSheetTrigger></EarlyTap>
    <PhoneSheetContent fit title={title} closeLabel={t("phoneBack")}>
      <div className="flex flex-col items-stretch [&_[data-button]]:h-[49px] [&_[data-button]]:w-full [&_[data-button]]:justify-start [&_[data-button]]:gap-[13px] [&_[data-button]]:rounded-none [&_[data-button]]:px-0 [&_[data-button]]:text-[15px] [&_[data-button]]:font-normal [&_[data-button]]:border-0 [&_[data-button]]:border-b [&_[data-button]]:border-[var(--hv-line)] [&_[data-button]]:bg-transparent [&_[data-button]]:shadow-none [&_[data-button]:hover]:bg-transparent [&>[data-button]:last-child]:border-b-0 [&_[data-button]_svg]:!size-[21px] [&_[data-button]_svg]:stroke-[1.75] [&>button]:h-[49px] [&>button]:!min-h-[49px] [&>button]:border-b [&>button]:border-[var(--hv-line)] [&_[role=group]]:border-b-0 [&_[role=group]>p]:px-0 [&_[role=group]>p]:pt-4 [&_[role=group]>p]:pb-1 [&_[role=group]>p]:font-medium">
        {/* A filter sheet has no add row: the list's + stands beside its button. */}
        {add && !filter && <button type="button" disabled={(add as HTMLButtonElement).disabled || add.getAttribute("aria-disabled") === "true"} className={cn(phoneSheetOption, "disabled:opacity-50")} onClick={() => { setOpen(false); add.click(); }}><Plus aria-hidden="true" />{add.getAttribute("aria-label")}</button>}
        {actions.filter((action) => !action.hidden).map((action) => {
          const Icon = action.icon;
          const body = <>{Icon && <Icon aria-hidden="true" />}{action.label}<PhoneSheetCheck show={action.checked === true} /></>;
          const cls = cn(phoneSheetOption, action.destructive && "text-destructive");
          return action.href
            ? <Link key={action.id} href={action.href} {...(action.external ? { target: "_blank", rel: "noopener" } : {})} className={cls} onClick={() => setOpen(false)}>{body}</Link>
            : <button key={action.id} type="button" aria-pressed={action.checked === undefined ? undefined : action.checked} className={cls} onClick={() => { setOpen(false); action.onSelect?.(); }}>{body}</button>;
        })}
        {children}
        {pinnable && <button type="button" data-pin-home="" className={phoneSheetOption} onClick={() => { setOpen(false); pinnable.toggle(); }}>
          {pinnable.on ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}{t(pinnable.on ? "unpinHome" : "pinHome")}</button>}
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
