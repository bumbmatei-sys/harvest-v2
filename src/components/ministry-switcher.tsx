/** Derived from Shadcn UI Kit item dashboard-dropdown7 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 2). Local changes: docs/ui-sources.md. */
"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Check, ChevronsUpDown, LayoutGrid, Plus } from "lucide-react";
import { ministryHref, ministryMatches, shouldShowMinistrySearch, switcherRoleKey, type SwitcherMinistry } from "@/lib/ministry-switcher";
import { ownsMinistry } from "@/lib/ministry-landing";
import { useClosingMinistries } from "@/components/ministry-closing/closing-ministries";
import { MinistryMark } from "@/components/phone-nav/phone-header";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

const itemClass = "min-h-11 lg:min-h-0 gap-3 py-2 lg:py-1.5";
function useRoleDetail() {
  const t = useTranslations("ComponentsAppShell");
  return (item: SwitcherMinistry) => {
    const key = switcherRoleKey(item.role);
    const role = key ? t(`roles.${key}`) : item.role;
    return item.memberCount === undefined ? role : t("roleAndMembers", { role, members: t("memberCount", { count: item.memberCount }) });
  };
}
/** The ministry's picture (its own, or its initials), name, role and member count, and a check on the current ministry. */
function MinistryRow({ item, current }: { item: SwitcherMinistry; current: boolean }) {
  const detail = useRoleDetail()(item);
  return <>
    <MinistryMark name={item.name} logoUrl={item.logoUrl} />
    <span className="min-w-0 flex-1"><span data-workspace-name className="block truncate text-sm font-medium">{item.name}</span><span className="block truncate text-xs text-muted-foreground">{detail}</span></span>
    {current && <Check aria-hidden="true" className="size-4 shrink-0 text-foreground" />}
  </>;
}

/** A closing ministry's row: the ministry's circle, its name and the days left. */
function ClosingRow({ name, detail }: { name: string; detail: string }) {
  return <><MinistryMark name={name} /><span className="min-w-0 flex-1"><span data-workspace-name className="block truncate text-sm font-medium">{name}</span><span className="block truncate text-xs text-muted-foreground">{detail}</span></span></>;
}

/**
 * Ministry switcher inside the account (profile picture) menu.
 * Up to five ministries are listed as menu items that navigate like links. Above five the menu shows the current
 * ministry and a "Switch ministry" item that opens the searchable list (a text field cannot live inside a menu).
 */
export function MinistrySwitcher({ ministries, selected, onNavigate, onOpenSearch, allHref }: { ministries: readonly SwitcherMinistry[]; selected?: string; onNavigate?: () => void; onOpenSearch: () => void; /** Adds "All ministries" as the last entry. */ allHref?: string }) {
  const t = useTranslations("ComponentsAppShell");
  const closing = useClosingMinistries();
  const searchable = shouldShowMinistrySearch(ministries.length);
  const current = ministries.find((item) => item.tenantId === selected);
  const listed = searchable ? (current ? [current] : []) : ministries;
  // One owned ministry per account (17 Dec 2026): an owner is not offered another one.
  const owns = ownsMinistry(ministries);
  return <>
    <DropdownMenuLabel>{t("workspaces")}</DropdownMenuLabel>
    <DropdownMenuGroup aria-label={t("workspaces")}>
      {listed.map((item) => <DropdownMenuItem key={item.tenantId} asChild className={itemClass}>
        <Link href={ministryHref(item.tenantId)} aria-current={item.tenantId === selected ? "true" : undefined} onClick={onNavigate}><MinistryRow item={item} current={item.tenantId === selected} /></Link>
      </DropdownMenuItem>)}
      {searchable && <DropdownMenuItem className={itemClass} onSelect={onOpenSearch}><ChevronsUpDown aria-hidden="true" />{t("switchMinistry")}</DropdownMenuItem>}
      {closing.map((item) => <DropdownMenuItem key={item.tenantId} asChild className={itemClass}>
        <Link href={item.href} onClick={onNavigate} data-closing-row=""><ClosingRow name={item.name} detail={item.detail} /></Link>
      </DropdownMenuItem>)}
    </DropdownMenuGroup>
    {ministries.length === 0 && closing.length === 0 && <DropdownMenuItem disabled className={itemClass}>{t("noMinistries")}</DropdownMenuItem>}
    {!owns && <>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild className={itemClass}><Link href="/workspaces/new" onClick={onNavigate}><Plus aria-hidden="true" />{t("createMinistry")}</Link></DropdownMenuItem>
    </>}
    {allHref && <>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild className={itemClass}><Link href={allHref} onClick={onNavigate}><LayoutGrid aria-hidden="true" />{t("allMinistries")}</Link></DropdownMenuItem>
    </>}
  </>;
}

/** Searchable ministry list (cmdk): arrow keys, type to filter, Enter to go, Escape to close with focus restored by the caller. */
export function MinistrySearchDialog({ ministries, selected, open, onOpenChange, onNavigate, onCloseAutoFocus }: {
  ministries: readonly SwitcherMinistry[]; selected?: string; open: boolean; onOpenChange: (open: boolean) => void; onNavigate?: () => void; onCloseAutoFocus?: (event: Event) => void;
}) {
  const t = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const closing = useClosingMinistries();
  const [query, setQuery] = useState("");
  const names = new Map([...ministries, ...closing].map((item) => [item.tenantId, item.name]));
  const go = (href: string) => { onOpenChange(false); onNavigate?.(); if (!navigationBlocked(href)) router.push(href); };
  return <Dialog open={open} onOpenChange={(next) => { if (!next) setQuery(""); onOpenChange(next); }}>
    <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="gap-0 overflow-hidden p-0 sm:max-w-md">
      <DialogTitle className="sr-only">{t("switchMinistry")}</DialogTitle>
      <DialogDescription className="sr-only">{t("switchMinistryHelp")}</DialogDescription>
      <Command loop filter={(value, search) => ministryMatches(names.get(value) ?? "", search) ? 1 : 0}>
        <CommandInput value={query} onValueChange={setQuery} placeholder={t("searchMinistries")} aria-label={t("searchMinistries")} className="h-12 text-base md:text-sm" />
        <CommandList className="max-h-[min(60dvh,20rem)]">
          <CommandEmpty>{t("noMinistriesFound")}</CommandEmpty>
          <CommandGroup>
            {ministries.map((item) => <CommandItem key={item.tenantId} value={item.tenantId} className="min-h-11 gap-3 py-2"
              onSelect={() => go(ministryHref(item.tenantId))}>
              <MinistryRow item={item} current={item.tenantId === selected} />
            </CommandItem>)}
            {closing.map((item) => <CommandItem key={item.tenantId} value={item.tenantId} className="min-h-11 gap-3 py-2" data-closing-row="" onSelect={() => go(item.href)}>
              <ClosingRow name={item.name} detail={item.detail} />
            </CommandItem>)}
          </CommandGroup>
        </CommandList>
      </Command>
    </DialogContent>
  </Dialog>;
}
