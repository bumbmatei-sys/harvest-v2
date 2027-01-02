/** Harvest-owned composition from the founder's account menu mockup (docs/design/settings/account-menu-reference.html, 18 Dec 2026; mockups are approved sources, no kit item). Built on the shared DropdownMenu (menu roles, Escape, outside tap, focus return), the existing ministry switcher helpers and routes, and the Plan and usage meter. Colours are theme tokens only. Notes: docs/ui-sources.md. */
"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowUp, Check, ChevronRight, ChevronsUpDown, CircleHelp, LogOut, Plus, Settings, UserRound, UsersRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useMyPhoto } from "@/hooks/use-my-photo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useClosingMinistries } from "@/components/ministry-closing/closing-ministries";
import { ExtraMenuRowContext } from "@/components/extra-menu-row";
import { MinistrySearchDialog } from "@/components/ministry-switcher";
import { MinistryMark } from "@/components/phone-nav/phone-header";
import { usePlanUsage } from "@/components/plan/use-plan-usage";
import { useSettings } from "@/components/settings/settings-context";
import { ownsMinistry, personalHomePath } from "@/lib/ministry-landing";
import { ministryHref, shouldShowMinistrySearch, switcherRoleKey, type SwitcherMinistry } from "@/lib/ministry-switcher";
import { cn } from "@/lib/utils";
import { firstCharacter } from "@/lib/initials";

const row = "min-h-11 w-full gap-3 rounded-[11px] px-3 py-2.5 text-sm focus:bg-accent data-[highlighted]:bg-accent";
const block = "p-1.5 [&+&]:border-t";
const tile = "grid size-[37px] shrink-0 place-items-center rounded-[11px] border bg-accent text-xs font-semibold text-accent-foreground";
/** The selected row: the accent token, with a primary tint in dark where the accent surface is too close to the menu surface to read. */
const chosen = "bg-accent text-accent-foreground dark:bg-primary/20 dark:focus:bg-primary/25 dark:data-[highlighted]:bg-primary/25";
const iconSize = "size-5 shrink-0";

/** Up to two initials from a display name (or the first letter of an email). */
function initials(name: string) {
  const words = (/\s/u.test(name.trim()) ? name : name.split("@")[0]).split(/\s+/u).filter(Boolean);
  return words.length > 1 ? `${firstCharacter(words[0])}${firstCharacter(words[words.length - 1])}` : firstCharacter(words[0] ?? name);
}

/** The plan row: plan name, contacts used of the limit and a thin track; opens Plan and usage. Owners only (the plan read is owner only). */
function PlanRow({ tenantId, onOpen }: { tenantId: string; onOpen: () => void }) {
  const t = useTranslations("AccountMenu"), plans = useTranslations("Plans"), format = useFormatter();
  const { state } = usePlanUsage(tenantId);
  const ready = state.status === "ready" ? state.usage : null;
  const contacts = ready?.meters.contacts, limit = contacts && contacts.limit !== "unlimited" ? (contacts.limit as number) : null;
  const percent = contacts && limit ? Math.min(100, Math.round((contacts.used / limit) * 100)) : 0;
  return <DropdownMenuItem className={cn(row, "flex-col items-stretch gap-0")} onSelect={onOpen} aria-label={state.status === "loading" ? t("planLoading") : undefined} data-plan-usage="">
    {state.status === "loading" && <Skeleton className="h-4 w-40" />}
    {state.status === "error" && <span className="truncate text-muted-foreground">{plans("menu.unavailable")}</span>}
    {ready && contacts && <>
      <span className="flex items-baseline gap-3"><b className="flex-1 truncate font-semibold">{t("plan", { plan: plans(`names.${ready.plan}`) })}</b>
        <span className="text-xs text-muted-foreground">{limit === null ? t("contactsUnlimited", { used: format.number(contacts.used) }) : t("contacts", { used: format.number(contacts.used), limit: format.number(limit) })}</span></span>
      {limit !== null && <span aria-hidden="true" className="mt-[11px] block h-[5px] overflow-hidden rounded-lg bg-border"><span className="block h-full rounded-lg bg-primary" style={{ width: `${percent}%` }} /></span>}
    </>}
  </DropdownMenuItem>;
}

/**
 * The profile-picture menu (founder mockup, 18 Dec 2026), one component for the phone header avatar and the desktop sidebar: identity (name, "Harvest account"),
 * Switch ministry (the person's ministries with the ministry's picture, role and member count, a check on the current one, then Personal app), in a ministry the plan row and a
 * disabled Upgrade, Settings and Sign out. On a phone a shade covers the page under the header; Escape and a tap outside close it.
 */
export function AccountMenu({ email, name, ministries, selected, busy, container, onSignOut, onNavigate, side = "top", phone = false, face }: {
  email: string; name: string; ministries: readonly SwitcherMinistry[]; selected?: string; busy: boolean; container?: HTMLElement | null;
  onSignOut: () => void; /** Runs before a navigation or Settings opens (closes the mobile sidebar). */ onNavigate?: () => void; side?: "top" | "bottom"; /** The phone header's avatar: round tile, shade under the header. */ phone?: boolean; /** Drawn in place of the plain initials (the phone headers' coloured avatar). */ face?: React.ReactNode;
}) {
  const t = useTranslations("ComponentsAppShell"), menu = useTranslations("AccountMenu"), plans = useTranslations("Plans");
  const settings = useSettings(), extra = useContext(ExtraMenuRowContext), photo = useMyPhoto();
  const [open, setOpen] = useState(false), [searchOpen, setSearchOpen] = useState(false), [shadeTop, setShadeTop] = useState(56);
  const triggerRef = useRef<HTMLButtonElement>(null), pending = useRef(false);
  const closing = useClosingMinistries();
  const current = ministries.find((item) => item.tenantId === selected);
  const owner = current?.role === "owner", inMinistry = current !== undefined;
  const searchable = shouldShowMinistrySearch(ministries.length), listed = searchable ? (current ? [current] : []) : ministries;
  useEffect(() => {
    if (!open || !phone) return;
    const header = triggerRef.current?.closest("[data-shell-header]") ?? triggerRef.current;
    setShadeTop(Math.round(header?.getBoundingClientRect().bottom ?? 56));
  }, [open, phone]);
  const roleDetail = (item: SwitcherMinistry) => {
    const key = switcherRoleKey(item.role), role = key ? t(`roles.${key}`) : item.role;
    return item.memberCount === undefined ? role : t("roleAndMembers", { role, members: t("memberCount", { count: item.memberCount }) });
  };
  const leave = () => { pending.current = true; onNavigate?.(); };
  return <>
    <DropdownMenu modal={false} open={open} onOpenChange={(value) => { if (value) settings?.warm(); setOpen(value); }}>
      <DropdownMenuTrigger asChild>
        <Button ref={triggerRef} variant="ghost" size="icon-responsive" disabled={busy} aria-label={t("accountMenu")} className={cn("shrink-0 p-0", phone && "hover:bg-transparent aria-expanded:bg-transparent")}>
          {face ?? <Avatar className="size-8 shrink-0 border border-sidebar-border [[data-phone-account]_&]:size-[37px] [[data-phone-account]_&]:border-border [[data-phone-account]_&]:bg-card [[data-phone-account]_&]:text-xs [[data-unified-phone]_[data-phone-account]_&]:size-[34px] [[data-unified-phone]_[data-phone-account]_&]:border-0 [[data-unified-phone]_[data-phone-account]_&]:bg-[var(--hv-avatar)] [[data-unified-phone]_[data-phone-account]_&]:text-[15px] [[data-unified-phone]_[data-phone-account]_&]:font-semibold" aria-hidden="true">{photo && <AvatarImage src={photo} alt="" className="object-cover" />}<AvatarFallback className="bg-transparent uppercase">{initials(name)}</AvatarFallback></Avatar>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent sheetTitle={name} sheetSubtitle={menu("harvestAccount")} container={container ?? undefined} side={side} align="start" sideOffset={phone ? 4 : 8} collisionPadding={12} data-account-menu=""
        className={cn("w-[min(302px,calc(100vw-24px))] gap-0 rounded-[18px] border bg-popover p-0 shadow-soft", phone && "max-h-[calc(100dvh-74px)]")}
        onCloseAutoFocus={(event) => { if (pending.current) { pending.current = false; event.preventDefault(); } }}>
        <div className={cn(block, "px-[18px] py-4")} data-account-identity="">
          <b className="block truncate text-base leading-[1.4] tracking-tight">{name}</b>
          <small className="mt-[3px] block truncate text-xs leading-[1.4] text-muted-foreground" title={email}>{menu("harvestAccount")}</small>
        </div>
        <DropdownMenuGroup className={block} aria-label={t("switchMinistry")}>
          <DropdownMenuLabel className="mx-3 mb-[3px] mt-[7px] p-0 text-xs font-medium text-muted-foreground">{t("switchMinistry")}</DropdownMenuLabel>
          {listed.map((item) => {
            const active = item.tenantId === selected;
            return <DropdownMenuItem key={item.tenantId} asChild className={cn(row, active && chosen)}>
              <Link href={ministryHref(item.tenantId)} aria-current={active ? "true" : undefined} onClick={leave}>
                <MinistryMark name={item.name} logoUrl={item.logoUrl} />
                <span className="min-w-0 flex-1"><b data-workspace-name className="block truncate font-semibold tracking-tight">{item.name}</b><small className={cn("mt-[3px] block truncate text-xs", active ? "text-accent-foreground" : "text-muted-foreground")}>{roleDetail(item)}</small></span>
                {active && <Check aria-hidden="true" className={cn(iconSize, "text-accent-foreground")} />}
              </Link>
            </DropdownMenuItem>;
          })}
          {searchable && <DropdownMenuItem className={row} onSelect={() => { pending.current = true; setSearchOpen(true); }}><ChevronsUpDown aria-hidden="true" className={iconSize} />{t("switchMinistry")}</DropdownMenuItem>}
          {closing.map((item) => <DropdownMenuItem key={item.tenantId} asChild className={row}>
            <Link href={item.href} onClick={leave} data-closing-row="">
              <MinistryMark name={item.name} />
              <span className="min-w-0 flex-1"><b data-workspace-name className="block truncate font-semibold tracking-tight">{item.name}</b><small className="mt-[3px] block truncate text-xs text-muted-foreground">{item.detail}</small></span>
            </Link>
          </DropdownMenuItem>)}
          {ministries.length === 0 && closing.length === 0 && <DropdownMenuItem disabled className={row}>{t("noMinistries")}</DropdownMenuItem>}
          <DropdownMenuItem asChild className={cn(row, !inMinistry && ministries.length > 0 && chosen)}>
            <Link href={personalHomePath} onClick={leave}>
              <span aria-hidden="true" className={cn(tile, !inMinistry && ministries.length > 0 && "bg-popover text-foreground")}><UserRound className={iconSize} /></span>
              <span className="min-w-0 flex-1 truncate">{menu("personalApp")}</span>
            </Link>
          </DropdownMenuItem>
          {/* One owned ministry per account (17 Dec 2026): an owner is not offered another one. */}
          {!ownsMinistry(ministries) && <DropdownMenuItem asChild className={row}><Link href="/workspaces/new" onClick={leave}><span aria-hidden="true" className={tile}><Plus className={iconSize} /></span>{t("createMinistry")}</Link></DropdownMenuItem>}
        </DropdownMenuGroup>
        {inMinistry && owner && selected && <DropdownMenuGroup className={block}>
          <PlanRow tenantId={selected} onOpen={() => { leave(); settings?.open("plan", triggerRef.current); }} />
          <DropdownMenuItem className={row} data-plan-upgrade="" onSelect={() => { leave(); settings?.open("plan", triggerRef.current); }}><ArrowUp aria-hidden="true" className={iconSize} /><span className="flex-1">{plans("upgrade")}</span></DropdownMenuItem>
        </DropdownMenuGroup>}
        <DropdownMenuGroup className={block}>
          <DropdownMenuItem className={row} onSelect={() => { leave(); settings?.open(undefined, triggerRef.current); }}><Settings aria-hidden="true" className={iconSize} /><span className="flex-1">{t("settings")}</span><ChevronRight aria-hidden="true" className={iconSize} /></DropdownMenuItem>
          {extra && <DropdownMenuItem asChild className={row}><Link href={extra.href} prefetch={false} onClick={leave} data-extra-row=""><UsersRound aria-hidden="true" className={iconSize} /><span className="flex-1">{extra.label}</span><ChevronRight aria-hidden="true" className={iconSize} /></Link></DropdownMenuItem>}
          <DropdownMenuItem className={row} onSelect={() => { leave(); settings?.open("help", triggerRef.current); }}><CircleHelp aria-hidden="true" className={iconSize} /><span className="flex-1">{t("phoneHelp")}</span><ChevronRight aria-hidden="true" className={iconSize} /></DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuGroup className={block}>
          <DropdownMenuItem className={row} disabled={busy} onSelect={onSignOut}><LogOut aria-hidden="true" className={iconSize} />{t("signOut")}</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    {open && phone && typeof document !== "undefined" && !document.querySelector("[data-unified-phone]") && createPortal(<div aria-hidden="true" data-account-shade="" className="fixed inset-x-0 bottom-0 z-40 bg-overlay" style={{ top: shadeTop }} />, document.body)}
    <MinistrySearchDialog ministries={ministries} selected={selected} open={searchOpen} onOpenChange={setSearchOpen} onNavigate={onNavigate}
      onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }} />
  </>;
}
