"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ellipsis, Plus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneSheet, PhoneSheetCheck, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "./phone-sheet";

/** One action of a list screen's ••• sheet, as data: a link (`href`) or a handler, with an icon and, for a choice, whether it is the chosen one. */
export type PhoneAction = { id: string; label: string; icon?: LucideIcon; href?: string; external?: boolean; onSelect?: () => void; checked?: boolean; destructive?: boolean; hidden?: boolean };

/**
 * The list header's ••• as the reference's bottom sheet, titled with the page name (founder's People reference, 18 Dec 2026): the screen's add first (it runs the
 * list header's own add button, which the unified phone hides and which stays the one source of the create dialog), then the screen's other actions given as
 * `actions` data or, for screens that already render rows of their own, as `children`. Drawn only with the unified menu.
 */
export function PhoneMoreSheet({ title, label, actions = [], children, className }: { title: string; /** The button's accessible name (default: More actions). */ label?: string; actions?: readonly PhoneAction[]; children?: React.ReactNode; className?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState<HTMLElement | null>(null);
  const desktop = useMediaQuery("(min-width: 1024px)");
  const change = (value: boolean) => { setOpen(value); setAdd(value ? document.querySelector<HTMLElement>("main [data-phone-list-head] [data-list-add]") : null); };
  const trigger = <Button type="button" variant="secondary" size="icon" aria-label={label ?? t("phoneMoreActions")} data-phone-more className={cn("hidden size-[45px] rounded-[13px] [[data-unified-phone]_&]:flex lg:hidden", className)}><Ellipsis aria-hidden="true" className="size-5" /></Button>;
  const shown = actions.filter((action) => !action.hidden);
  const addOff = add ? (add as HTMLButtonElement).disabled || add.getAttribute("aria-disabled") === "true" : false;
  const inside = (action: PhoneAction) => { const Icon = action.icon; return <>{Icon && <Icon aria-hidden="true" />}{action.label}<PhoneSheetCheck show={action.checked === true} /></>; };
  const linkProps = (action: PhoneAction) => action.external ? { target: "_blank", rel: "noopener" } : {};
  const rows = <div className="flex flex-col items-stretch [&_[data-button]]:h-[49px] [&_[data-button]]:w-full [&_[data-button]]:justify-start [&_[data-button]]:gap-[13px] [&_[data-button]]:rounded-none [&_[data-button]]:px-0 [&_[data-button]]:text-[15px] [&_[data-button]]:font-normal [&_[data-button]]:border-0 [&_[data-button]]:border-b [&_[data-button]]:border-[var(--hv-line)] [&_[data-button]]:bg-transparent [&_[data-button]]:shadow-none [&_[data-button]:hover]:bg-transparent [&_[data-button]:last-child]:border-b-0">
    {add && <button type="button" disabled={addOff} className={cn(phoneSheetOption, "disabled:opacity-50")} onClick={() => { setOpen(false); add.click(); }}><Plus aria-hidden="true" />{add.getAttribute("aria-label")}</button>}
    {shown.map((action) => {
      const cls = cn(phoneSheetOption, action.destructive && "text-destructive");
      return action.href
        ? <Link key={action.id} href={action.href} {...linkProps(action)} className={cls} onClick={() => setOpen(false)}>{inside(action)}</Link>
        : <button key={action.id} type="button" aria-pressed={action.checked === undefined ? undefined : action.checked} className={cls} onClick={() => { setOpen(false); action.onSelect?.(); }}>{inside(action)}</button>;
    })}
    {children}
  </div>;

  // From 1024px (founder, 22 Dec 2026) the same rows open at the button: a menu, or, where a screen adds its own controls, a popover they can be
  // tabbed through. The sheet's root stays around the popover, so a row that closes the sheet closes it too.
  if (desktop) {
    if (children) return <PhoneSheet open={open} onOpenChange={change}><Popover open={open} onOpenChange={change}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" aria-label={title} className="max-h-[70dvh] w-72 overflow-y-auto px-3 py-1 [&_a]:min-h-9! [&_button]:min-h-9! [&_button]:text-sm! [&_[data-button]]:h-9!">{rows}</PopoverContent>
    </Popover></PhoneSheet>;
    return <DropdownMenu open={open} onOpenChange={change}>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {add && <DropdownMenuItem disabled={addOff} onSelect={() => add.click()}><Plus aria-hidden="true" />{add.getAttribute("aria-label")}</DropdownMenuItem>}
        {shown.map((action) => action.href
          ? <DropdownMenuItem key={action.id} asChild variant={action.destructive ? "destructive" : "default"}><Link href={action.href} {...linkProps(action)}>{inside(action)}</Link></DropdownMenuItem>
          : <DropdownMenuItem key={action.id} variant={action.destructive ? "destructive" : "default"} {...(action.checked === undefined ? {} : { role: "menuitemcheckbox", "aria-checked": action.checked })} onSelect={() => action.onSelect?.()}>{inside(action)}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>;
  }

  return <PhoneSheet open={open} onOpenChange={change}>
    <PhoneSheetTrigger asChild>{trigger}</PhoneSheetTrigger>
    <PhoneSheetContent fit title={title} closeLabel={t("phoneBack")}>{rows}</PhoneSheetContent>
  </PhoneSheet>;
}
