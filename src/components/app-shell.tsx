/** Derived from Shadcn UI Kit item dashboard-shell8 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 2); its Quick Create button (nav-main) retrieved and approved 2026-12-04 for the desktop Create button. Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Building2, ChevronRight, CirclePlusIcon, LogOut, Settings, type LucideIcon } from "lucide-react";
import { modeAvailability, resolveMode, resolveModeNavigation, resolveNavigation, resolvePhoneNavigation, resolveSidebarTop, sectionLabel, type NavFeature, type NavItem, type NavMode, type PhoneCreateGroup } from "@/lib/navigation";
import { resolveUnifiedNavigation, resolveUnifiedPhoneNavigation, type UnifiedDestination, type UnifiedNavigation } from "@/lib/unified-navigation";
import { parseLastSections, readLastSections, subscribeLastSections, withVisited, writeLastSections } from "@/lib/unified-nav-memory";
import { SectionPageMenu } from "@/components/shell/section-page-menu";
import { PhoneCreateMenu } from "@/components/phone-nav/create-menu";
import { PhoneNotifications } from "@/components/phone-nav/notifications-button";
import { PhoneBackButton, PhoneDock, PhonePageTitle, PhoneSearch, PhoneSectionPills, phoneDockPadding } from "@/components/phone-nav/phone-nav";
import { useSectionSwipe } from "@/components/phone-nav/section-swipe";
import { SectionPlaceholder } from "@/components/phone-nav/section-placeholder";
import { availableModes, displayMode, modeForShortcut, modeSnapshot, rememberMode, subscribeMode } from "@/lib/shell-mode";
import { ModeSwitcher, modeLabelKey } from "@/components/mode-switcher";
import { menuButton } from "@/components/shell-styles";
import { EditingSidebar } from "@/components/editor/editing-sidebar";
import { ContextualSidebar } from "@/components/editor/contextual-sidebar";
import { EditorProvider, useContextualPortal, useEditorSidebar } from "@/components/editor/editor-context";
import type { Audience } from "@/lib/audience";
import { signOut as signOutDevice } from "@/lib/sign-out";
import { clearCheckInsForOtherMinistry } from "@/lib/event-checkin/idb-store";
import { NotificationsMenu } from "@/components/crm/tasks/notifications-menu";
import { useHydrated } from "@/hooks/use-hydrated";
import { BrandThemeMenu, ThemeToggle, WorkspaceTheme } from "@/components/theme-controls";
import type { BrandTheme } from "@/lib/theme";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { MinistrySearchDialog, MinistrySwitcher } from "@/components/ministry-switcher";
import { SettingsProvider } from "@/components/settings/settings-host";
import { useSettings } from "@/components/settings/settings-context";
import { PlanUsageMenuLine } from "@/components/plan/plan-usage-menu";
import { PlanLimitListener } from "@/components/plan/plan-limit-listener";
import { ShellHeaderSlot } from "@/components/shell-header-slot";
import { SidePane, SidePaneAssistantButton } from "@/components/side-pane/side-pane";
import { SidePaneProvider } from "@/components/side-pane/side-pane-context";
import { cn } from "@/lib/utils";
import type { ShellSettings } from "@/lib/settings-sections";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { IntentLink } from "@/components/intent-link";

type Workspace = { tenantId: string; name: string; role: string; audience?: Audience | null; timeZone?: string; memberCount?: number };
/** Optional header composition: page actions and a page-level search field. Both are empty unless a page supplies them. */
export type AppShellHeaderSlots = { actions?: React.ReactNode; search?: React.ReactNode };
function NavigationLink({ href, label, icon, active }: { href: string; label: string; icon: React.ReactNode; active: boolean }) {
  const { setOpenMobile, isMobile } = useSidebar();
  return <SidebarMenuItem><SidebarMenuButton asChild isActive={active} tooltip={isMobile ? undefined : label} className={menuButton}><IntentLink href={href} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>{icon}<span className="group-data-[collapsible=icon]:sr-only">{label}</span></IntentLink></SidebarMenuButton></SidebarMenuItem>;
}
function NavigationGroup({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  const { state, isMobile } = useSidebar();
  if (isMobile) return <SidebarGroup className="mt-6 px-[13px] py-0">
    <SidebarGroupLabel className="h-6 gap-1.5 px-2 text-[12px] font-normal text-sidebar-foreground/85">{icon}{label}</SidebarGroupLabel>
    <SidebarGroupContent><SidebarMenu className="gap-px">{children}</SidebarMenu></SidebarGroupContent>
  </SidebarGroup>;
  return <Collapsible defaultOpen className="group/collapsible">
    <SidebarGroup className="mt-6 px-[13px] py-0 group-data-[collapsible=icon]:mt-3 group-data-[collapsible=icon]:px-0">
      <SidebarGroupLabel asChild className="h-6 gap-1 px-2 text-[12px] font-normal text-sidebar-foreground/85 group-data-[collapsible=icon]:hidden">
        <CollapsibleTrigger>{icon}{label}<ChevronRight aria-hidden="true" className="size-[11px] transition-transform group-data-[state=open]/collapsible:rotate-90" /></CollapsibleTrigger>
      </SidebarGroupLabel>
      <CollapsibleContent forceMount={state === "collapsed" ? true : undefined}>
        <SidebarGroupContent><SidebarMenu className="gap-px">{children}</SidebarMenu></SidebarGroupContent>
      </CollapsibleContent>
    </SidebarGroup>
  </Collapsible>;
}
/**
 * Desktop section (lg and up; founder decision, 4 Dec 2026): only the section header carries an icon, and its pages hang from a thin line with a
 * small dot each (Eden pattern), the open page's dot filled. Built from the shared sidebar's SidebarMenuSub. In the icon rail the section is its
 * icon, with the name as a tooltip, and opens its pages in a flyout. Phones keep NavigationGroup.
 */
function SectionGroup({ label, icon: Icon, items }: { label: string; icon?: LucideIcon; items: (Omit<NavItem, "label"> & { label: string })[] }) {
  const { state, setOpenMobile } = useSidebar();
  const [open, setOpen] = useState(true);
  const active = items.some((item) => item.active);
  const icon = Icon ? <Icon aria-hidden="true" /> : null;
  if (state === "collapsed") return <SidebarMenuItem data-nav-section={label}>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><SidebarMenuButton tooltip={label} isActive={active} className={menuButton}>{icon}<span className="sr-only">{label}</span></SidebarMenuButton></DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-48 rounded-[12px]">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{label}</DropdownMenuLabel>
        {items.map((item) => <DropdownMenuItem key={item.id} asChild className={cn("gap-2.5", item.active && "bg-accent text-accent-foreground")}>
          <IntentLink href={item.href} aria-current={item.active ? "page" : undefined}><SectionDot active={item.active} />{item.label}</IntentLink>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </SidebarMenuItem>;
  return <Collapsible open={open} onOpenChange={setOpen} asChild className="group/collapsible">
    <SidebarMenuItem data-nav-section={label}>
      <CollapsibleTrigger asChild><SidebarMenuButton className={menuButton}>{icon}<span className="min-w-0 flex-1 truncate">{label}</span>
        <ChevronRight aria-hidden="true" className="ml-auto size-[13px]! text-sidebar-foreground/60 transition-transform group-data-[state=open]/collapsible:rotate-90" /></SidebarMenuButton></CollapsibleTrigger>
      <CollapsibleContent>
        {/* The line runs under the section icon's centre; each page's dot sits on it. */}
        <SidebarMenuSub className="mx-0 ml-4 mt-0.5 mb-1 gap-px pl-3 pr-0">
          {items.map((item) => <SidebarMenuSubItem key={item.id}>
            <SectionDot active={item.active} className="absolute top-1/2 -left-4 -translate-y-1/2" />
            <SidebarMenuSubButton asChild isActive={item.active} className="h-8 rounded-[8px] px-2 text-sm text-sidebar-foreground">
              <IntentLink href={item.href} aria-current={item.active ? "page" : undefined} onClick={() => setOpenMobile(false)}><span>{item.label}</span></IntentLink>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>)}
        </SidebarMenuSub>
      </CollapsibleContent>
    </SidebarMenuItem>
  </Collapsible>;
}
/** A page's dot on the section line: an outlined ring, filled with the primary colour for the open page. */
function SectionDot({ active, className }: { active: boolean; className?: string }) {
  return <span aria-hidden="true" data-nav-dot={active ? "active" : ""} className={cn("size-[7px] shrink-0 rounded-full border", active ? "border-primary bg-primary" : "border-sidebar-foreground/45 bg-sidebar", className)} />;
}
/**
 * A destination of the unified menu (founder direction, 17 Dec 2026): the same section look as SectionGroup (icon header, pages on a thin line with a
 * dot each), but the header is a link that opens the destination's remembered section, and the chevron beside it opens and closes the list. In the icon
 * rail the destination is its icon and opens a flyout of its sections. One level of sections; deeper pages are the page title's dropdown.
 */
function DestinationGroup({ destination, label, sections }: { destination: UnifiedDestination; label: string; sections: { id: string; label: string; href: string; active: boolean }[] }) {
  const t = useTranslations("ComponentsAppShell");
  const { state, setOpenMobile, isMobile } = useSidebar();
  // The open destination is unfolded and the others folded, so five destinations fit a laptop screen; the chevron overrides either way.
  const [manual, setManual] = useState<boolean | null>(null);
  const open = manual ?? destination.active;
  const setOpen = setManual;
  const Icon = destination.icon;
  const icon = <Icon aria-hidden="true" />;
  if (state === "collapsed" && !isMobile) return <SidebarMenuItem data-nav-section={label} data-nav-destination={destination.id}>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><SidebarMenuButton tooltip={label} isActive={destination.active} className={menuButton}>{icon}<span className="sr-only">{label}</span></SidebarMenuButton></DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-48 rounded-[12px]">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{label}</DropdownMenuLabel>
        {sections.map((section) => <DropdownMenuItem key={section.id} asChild className={cn("gap-2.5", section.active && "bg-accent text-accent-foreground")}>
          <IntentLink href={section.href} aria-current={section.active ? "page" : undefined}><SectionDot active={section.active} />{section.label}</IntentLink>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  </SidebarMenuItem>;
  return <Collapsible open={open} onOpenChange={setOpen} asChild className="group/collapsible">
    <SidebarMenuItem data-nav-section={label} data-nav-destination={destination.id}>
      <SidebarMenuButton asChild isActive={destination.active} tooltip={isMobile ? undefined : label} className={cn(menuButton, "pr-9")}>
        <IntentLink href={destination.href} data-nav-destination-link="" onClick={() => setOpenMobile(false)}>{icon}<span className="min-w-0 flex-1 truncate">{label}</span></IntentLink>
      </SidebarMenuButton>
      <CollapsibleTrigger asChild><SidebarMenuAction aria-label={t(open ? "navCollapse" : "navExpand", { section: label })} className="top-1.5 size-8 lg:size-6">
        <ChevronRight aria-hidden="true" className="size-[13px]! text-sidebar-foreground/60 transition-transform group-data-[state=open]/collapsible:rotate-90" /></SidebarMenuAction></CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub className="mx-0 ml-4 mt-0.5 mb-1 gap-px pl-3 pr-0">
          {sections.map((section) => <SidebarMenuSubItem key={section.id}>
            <SectionDot active={section.active} className="absolute top-1/2 -left-4 -translate-y-1/2" />
            <SidebarMenuSubButton asChild isActive={section.active} className="h-8 rounded-[8px] px-2 text-sm text-sidebar-foreground max-lg:min-h-11">
              <IntentLink href={section.href} aria-current={section.active ? "page" : undefined} onClick={() => setOpenMobile(false)}><span>{section.label}</span></IntentLink>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>)}
        </SidebarMenuSub>
      </CollapsibleContent>
    </SidebarMenuItem>
  </Collapsible>;
}
/**
 * The desktop sidebar's Create button (Shadcn UI Kit dashboard-shell8's Quick Create button, approved 2026-12-04): it opens the same create menu as
 * the phone's + button, with the same role filtering, from the left. Hidden on phones, where the phone menu has its own.
 */
function SidebarCreate({ groups }: { groups: PhoneCreateGroup[] }) {
  const t = useTranslations("ComponentsAppShell");
  const { isMobile } = useSidebar();
  if (isMobile || !groups.length) return null;
  return (
    <SidebarGroup className="px-[13px] pt-1 pb-2 group-data-[collapsible=icon]:px-0">
      <SidebarGroupContent className="flex flex-col gap-2">
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-2">
            <PhoneCreateMenu groups={groups} side="left" trigger={
            <SidebarMenuButton
              tooltip={t("phoneCreate")}
              data-sidebar-create=""
              className={cn(menuButton, "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground min-w-8 duration-200 ease-linear", "font-medium data-[state=open]:bg-primary data-[state=open]:hover:bg-primary data-[state=open]:hover:text-primary-foreground")}
            >
              <CirclePlusIcon aria-hidden="true" />
              <span className="group-data-[collapsible=icon]:sr-only">{t("phoneCreate")}</span>
            </SidebarMenuButton>} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
/** Up to two initials from a display name (or the first letter of an email). */
function initials(name: string) {
  const words = (/\s/u.test(name.trim()) ? name : name.split("@")[0]).split(/\s+/u).filter(Boolean);
  return words.length > 1 ? `${[...words[0]][0]}${[...words[words.length - 1]][0]}` : [...(words[0] ?? name)][0] ?? "";
}
/** The profile-picture menu: ministry switcher first, then profile, appearance and sign out. */
function AccountMenu({ email, name, workspaces, selected, busy, container, onSignOut, side = "top" }: { email: string; name: string; workspaces: Workspace[]; selected?: string; busy: boolean; container: HTMLElement | null; onSignOut: () => void; side?: "top" | "bottom" }) {
  const t = useTranslations("ComponentsAppShell");
  const { setOpenMobile } = useSidebar();
  const [searchOpen, setSearchOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchPending = useRef(false), settingsPending = useRef(false);
  const settings = useSettings();
  const closeSidebar = () => setOpenMobile(false);
  // Plan and usage is owners only (the plan read is owner only): the owner's menu carries the plan line and its Coming soon upgrade.
  const owner = workspaces.find((item) => item.tenantId === selected)?.role === "owner";
  return <>
    <DropdownMenu modal={false}><DropdownMenuTrigger asChild>
      <Button ref={triggerRef} variant="ghost" size="icon-responsive" disabled={busy} aria-label={t("accountMenu")} className="shrink-0 p-0">
        <Avatar className="size-8 shrink-0 border border-sidebar-border [[data-phone-account]_&]:size-[37px] [[data-phone-account]_&]:border-border [[data-phone-account]_&]:bg-card [[data-phone-account]_&]:text-xs [[data-unified-phone]_[data-phone-account]_&]:size-[34px] [[data-unified-phone]_[data-phone-account]_&]:border-0 [[data-unified-phone]_[data-phone-account]_&]:bg-[var(--hv-avatar)] [[data-unified-phone]_[data-phone-account]_&]:text-[15px] [[data-unified-phone]_[data-phone-account]_&]:font-semibold" aria-hidden="true"><AvatarFallback className="bg-transparent uppercase">{initials(name)}</AvatarFallback></Avatar>
      </Button>
    </DropdownMenuTrigger><DropdownMenuContent container={container ?? undefined} side={side} align="start" collisionPadding={8} className="w-72 max-w-[calc(100vw-1rem)] rounded-[12px]"
      onCloseAutoFocus={(event) => { if (searchPending.current || settingsPending.current) { searchPending.current = false; settingsPending.current = false; event.preventDefault(); } }}>
      <DropdownMenuLabel className="flex min-w-0 flex-col gap-0.5"><span className="truncate text-sm font-medium">{name}</span>{!email.startsWith(`${name}@`) && <span className="truncate text-xs font-normal text-muted-foreground">{email}</span>}</DropdownMenuLabel><DropdownMenuSeparator />
      <MinistrySwitcher ministries={workspaces} selected={selected} onNavigate={closeSidebar} onOpenSearch={() => { searchPending.current = true; setSearchOpen(true); }} />
      <DropdownMenuSeparator />
      {owner && selected && <><PlanUsageMenuLine tenantId={selected} /><DropdownMenuSeparator /></>}
      <DropdownMenuItem className="min-h-11 lg:min-h-0" onSelect={() => { settingsPending.current = true; closeSidebar(); settings?.open(undefined, triggerRef.current); }}><Settings aria-hidden="true" />{t("settings")}</DropdownMenuItem>
      <DropdownMenuItem asChild className="min-h-11 lg:min-h-0"><Link href="/profile" onClick={closeSidebar}>{t("profile")}</Link></DropdownMenuItem>
      <DropdownMenuSeparator /><BrandThemeMenu /><DropdownMenuSeparator />
      <DropdownMenuItem className="min-h-11 lg:min-h-0" disabled={busy} onSelect={onSignOut}><LogOut aria-hidden="true" />{t("signOut")}</DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
    <MinistrySearchDialog ministries={workspaces} selected={selected} open={searchOpen} onOpenChange={setSearchOpen} onNavigate={closeSidebar}
      onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }} />
  </>;
}
const modeNavId = "shell-mode-navigation";
/**
 * An open editor swaps the entry list for the item's own sidebar, and a page-owned contextual sidebar (Inbox) replaces the whole sidebar the same
 * way, while `owns` (the menu that owns the page is the one shown). Focus follows the swap: into the frame's back arrow when it opens, back to the
 * current entry when it closes. Never on first render, so a direct load keeps the page's own focus.
 */
function useSidebarSwap(owns: boolean) {
  const editor = useEditorSidebar();
  const editing = editor !== null && owns;
  const portal = useContextualPortal();
  const contextual = !editing && portal.spec !== null && owns;
  const swapped = editing || contextual;
  const wasSwapped = useRef(swapped);
  useEffect(() => {
    if (wasSwapped.current === swapped) return;
    wasSwapped.current = swapped;
    const root = document.querySelector<HTMLElement>(`#${modeNavId}`);
    const target = swapped ? root?.querySelector<HTMLElement>("[data-contextual-back] a") : (root?.querySelector<HTMLElement>('a[aria-current="page"]') ?? root?.querySelector<HTMLElement>("a[href]"));
    target?.focus();
  }, [swapped]);
  return { editor, editing, portal, contextual, swapped };
}
/** Per-mode sidebar (shell slice 2, behind a flag): the switcher plus the groups of the shown mode. Choosing a mode never navigates. */
function ModeNavigation({ selected, workspace, pathname, features, create, announce }: { selected: string; workspace?: Workspace; pathname: string; features: readonly NavFeature[]; create: PhoneCreateGroup[]; announce: (message: string) => void }) {
  const t = useTranslations("ComponentsAppShell");
  const { isMobile } = useSidebar();
  const viewer = { role: workspace?.role, audience: workspace?.audience, features };
  const available = useMemo(() => availableModes(modeAvailability({ role: workspace?.role, audience: workspace?.audience, features, keepTop: isMobile })), [workspace?.role, workspace?.audience, features, isMobile]);
  const choice = useSyncExternalStore(subscribeMode, modeSnapshot, () => null);
  const [peek, setPeek] = useState<{ mode: NavMode; pathname: string } | null>(null);
  // A preview ends on every navigation, so Back to the page it was made on does not bring it back.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) { setSeenPath(pathname); setPeek(null); }
  const navRef = useRef<HTMLElement>(null);
  const focusNav = useRef(false);
  // The remembered choice only matters on neutral pages; the server snapshot is null so the first render matches the server.
  const derived = resolveMode({ pathname, choice }).mode;
  const mode = displayMode({ derived, peek, pathname, available });
  const select = useCallback((next: NavMode, fromKeyboard = false) => {
    if (next === mode || !available.includes(next)) return;
    setPeek({ mode: next, pathname }); rememberMode(next);
    focusNav.current = fromKeyboard;
    announce(t("modeAnnouncement", { mode: t(modeLabelKey(next)) }));
  }, [mode, available, pathname, announce, t]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = modeForShortcut({ ctrlKey: event.ctrlKey, metaKey: event.metaKey, altKey: event.altKey, shiftKey: event.shiftKey, code: event.code, target: event.target as HTMLElement | null, getModifierState: (key) => event.getModifierState(key) }, document.activeElement as HTMLElement | null);
      if (!target || !available.includes(target)) return;
      event.preventDefault(); select(target, true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [available, select]);
  useEffect(() => {
    if (!focusNav.current) return;
    focusNav.current = false;
    // The mode's own first row (the top rows and Create are shared by every mode).
    navRef.current?.querySelector<HTMLElement>("[data-mode-entries] :is(a[href], button)")?.focus();
  }, [mode]);
  const { groups } = resolveModeNavigation({ tenantId: selected, ...viewer, pathname, mode });
  // Home, Discover and Communities lead every mode on the desktop (founder decision, 4 Dec 2026); phones keep each mode's own groups.
  const top = isMobile ? null : resolveSidebarTop({ tenantId: selected, ...viewer, pathname });
  const shown = top ? groups : resolveModeNavigation({ tenantId: selected, ...viewer, pathname, mode, keepTop: true }).groups;
  const modeLabel = t(modeLabelKey(mode));
  // An open editor swaps the entry list for the item's own sidebar while the owning mode is shown (mode === derived; previewing another mode shows
  // that mode's entries so the user is never trapped); the logo row and mode switcher stay.
  const { editor, editing, portal, contextual, swapped } = useSidebarSwap(mode === derived);
  const entries = <nav ref={navRef} id={modeNavId} aria-label={t("workspaceNavigationMode", { mode: modeLabel })} data-shell-mode={mode}>
      <SidebarCreate groups={create} />
      {top && <SidebarGroup className="px-[13px] py-0 group-data-[collapsible=icon]:px-0"><SidebarMenu className="gap-px" data-sidebar-top="">
        {top.items.map(({ id, href, active, label, icon: Icon }) => <NavigationLink key={id} href={href} active={active} label={t(label)} icon={<Icon aria-hidden="true" />} />)}
      </SidebarMenu></SidebarGroup>}
      <div data-mode-entries="">
      {mode === "operations" && <SidebarGroup className="px-[13px] py-0 group-data-[collapsible=icon]:px-0">
        <SidebarMenu className="gap-px"><NavigationLink href="/" active={false} label={t("workspaces")} icon={<Building2 aria-hidden="true" />} /></SidebarMenu>
      </SidebarGroup>}
      {!isMobile && <SidebarGroup className="mt-3 px-[13px] py-0 group-data-[collapsible=icon]:mt-1 group-data-[collapsible=icon]:px-0"><SidebarMenu className="gap-0.5" data-sidebar-sections="">
        {groups.filter((group) => !group.pinned).map((group) => <SectionGroup key={group.id} label={t(group.label)} icon={group.icon} items={group.items.map((item) => ({ ...item, label: t(item.label) }))} />)}
      </SidebarMenu></SidebarGroup>}
      {isMobile && shown.map((group) => group.pinned
        ? <SidebarGroup key={group.id} className="px-[13px] py-0 group-data-[collapsible=icon]:px-0"><SidebarMenu className="gap-px">
          {group.items.map(({ id, href, active, label, icon: Icon }) => <NavigationLink key={id} href={href} active={active} label={t(label)} icon={<Icon aria-hidden="true" />} />)}
        </SidebarMenu></SidebarGroup>
        : <NavigationGroup key={group.id} label={t(group.label)} icon={group.icon ? <group.icon aria-hidden="true" className="size-3.5" /> : undefined}>
          {group.items.map(({ id, href, active, label, icon: Icon }) => <NavigationLink key={id} href={href} active={active} label={t(label)} icon={<Icon aria-hidden="true" />} />)}
        </NavigationGroup>)}
      </div>
    </nav>;
  return <>
    {/* One compact header row: logo left, mode icons right (a single mode needs no switcher). */}
    {!swapped && <SidebarHeader className="gap-0 p-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:py-2">
      <div className="flex h-[52px] items-center justify-between gap-2 pl-4 pr-3 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
        <IntentLink href="/" className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-md outline-none lg:min-h-0 focus-visible:ring-2 focus-visible:ring-sidebar-ring">
          <Image src="/brand/harvest-logo.png" width={24} height={24} alt="" className="size-6 shrink-0 object-contain" />
          <span className="truncate text-[17px] font-semibold text-sidebar-accent-foreground group-data-[collapsible=icon]:sr-only">{t("harvest")}</span>
        </IntentLink>
        {available.length > 1 && <ModeSwitcher modes={available} active={mode} controls={modeNavId} onSelect={(next) => select(next)} />}
      </div>
    </SidebarHeader>}
    <SidebarContent className="gap-0 pt-1">{editing && editor ? <EditingSidebar context={editor} id={modeNavId} />
      : contextual && portal.spec ? <ContextualSidebar id={modeNavId} title={portal.spec.title} back={portal.spec.back} label={portal.spec.label} slotRef={portal.setSlot} /> : entries}</SidebarContent>
  </>;
}
/**
 * The unified menu's sidebar (founder direction, 17 Dec 2026): Create, the Discover shortcut, then the five destinations with their sections. It replaces
 * the three-mode switcher and its per-mode groups; the editor and page-owned contextual sidebars still take the list over exactly as they did.
 */
function UnifiedNavigationView({ nav, create }: { nav: UnifiedNavigation; create: PhoneCreateGroup[] }) {
  const t = useTranslations("ComponentsAppShell");
  const { editor, editing, portal, contextual } = useSidebarSwap(true);
  const entries = <nav id={modeNavId} aria-label={t("workspaceNavigation")} data-unified-nav="">
    <SidebarCreate groups={create} />
    <div data-mode-entries="">
      <SidebarGroup className="px-[13px] py-0 group-data-[collapsible=icon]:px-0">
        <SidebarMenu className="gap-px"><NavigationLink href="/" active={false} label={t("workspaces")} icon={<Building2 aria-hidden="true" />} /></SidebarMenu>
      </SidebarGroup>
      <SidebarGroup className="mt-3 px-[13px] py-0 group-data-[collapsible=icon]:mt-1 group-data-[collapsible=icon]:px-0"><SidebarMenu className="gap-0.5" data-sidebar-sections="">
        {nav.destinations.map((destination) => <DestinationGroup key={destination.id} destination={destination} label={t(destination.label)} sections={destination.sections.map((section) => ({ id: section.id, label: t(section.label), href: section.href, active: section.active }))} />)}
      </SidebarMenu></SidebarGroup>
    </div>
    {nav.discover && <SidebarGroup className="mt-3 px-[13px] py-0 group-data-[collapsible=icon]:px-0"><SidebarMenu className="gap-px" data-sidebar-top="">
      <NavigationLink href={nav.discover.href} active={nav.discover.active} label={t(nav.discover.label)} icon={<nav.discover.icon aria-hidden="true" />} />
    </SidebarMenu></SidebarGroup>}
  </nav>;
  return <>
    {!(editing || contextual) && <SidebarHeader className="gap-0 p-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:py-2">
      <div className="flex h-[52px] items-center justify-between gap-2 pl-4 pr-3 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
        <IntentLink href="/" className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-md outline-none lg:min-h-0 focus-visible:ring-2 focus-visible:ring-sidebar-ring">
          <Image src="/brand/harvest-logo.png" width={24} height={24} alt="" className="size-6 shrink-0 object-contain" />
          <span className="truncate text-[17px] font-semibold text-sidebar-accent-foreground group-data-[collapsible=icon]:sr-only">{t("harvest")}</span>
        </IntentLink>
      </div>
    </SidebarHeader>}
    <SidebarContent className="gap-0 pt-1">{editing && editor ? <EditingSidebar context={editor} id={modeNavId} />
      : contextual && portal.spec ? <ContextualSidebar id={modeNavId} title={portal.spec.title} back={portal.spec.back} label={portal.spec.label} slotRef={portal.setSlot} /> : entries}</SidebarContent>
  </>;
}
/** The breadcrumb separator between the destination and the open page (a machine value, not copy). */
const breadcrumbSlash = "/";
export function AppShell({ children, workspaces, selected, email, name, brandTheme = "original", defaultOpen = true, features = [], header, modeSwitcher = false, unifiedNav = false, memoryUser, phoneMenu = false, assistant = false, settings = {} }: {
  features?: readonly NavFeature[]; header?: AppShellHeaderSlots;
  /** What the Settings pop-up can offer beyond the account: set by pages that know (workspace layout, profile). */
  settings?: ShellSettings;
  /** Shell slice 2 flag: three-mode switcher and per-mode sidebar. Off renders the single sidebar exactly as before. */
  modeSwitcher?: boolean;
  /** Unified menu (src/server/unified-nav.ts): five destinations with their sections in the sidebar instead of the mode switcher and its groups. Off keeps the earlier menus exactly. */
  unifiedNav?: boolean;
  /** The signed-in person's id, so the remembered sections are theirs on a shared device. */ memoryUser?: string;
  /** Harvest Mobile phone menu (bottom tabs, section and page pills, create button) below lg; on by default in the ministry layout. Off (HARVEST_PHONE_MENU=disabled) keeps the earlier phone layout. */
  phoneMenu?: boolean;
  /** Phase 0 S6 switch (src/server/assistant-panel.ts): the assistant view of the side pane. Off hides it entirely. */
  assistant?: boolean;
  children: React.ReactNode; workspaces: Workspace[]; selected?: string; email: string;
  /** The person's display name; the account row falls back to the part of the email before the @ when it is blank. */
  name?: string; brandTheme?: BrandTheme; defaultOpen?: boolean;
}) {
  const t = useTranslations("ComponentsAppShell");
  const pathname = usePathname(), router = useRouter(), searchParams = useSearchParams();
  // The phone menu tells Volunteers' views apart by ?tab= (they are pages of its dropdown); every other page is matched by its path alone.
  const navPath = pathname.endsWith("/volunteers") && searchParams.get("tab") ? `${pathname}?tab=${searchParams.get("tab")}` : pathname;
  const hydrated = useHydrated();
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [busy, setBusy] = useState(false);
  const [navigationContainer, setNavigationContainer] = useState<HTMLElement | null>(null);
  const paneSwitches = useMemo(() => ({ assistant }), [assistant]);
  const workspace = workspaces.find((item) => item.tenantId === selected);
  // Check-ins waiting on this device belong to one ministry: opening another ministry deletes them (founder decision, 9 Dec 2026).
  useEffect(() => { if (selected) void clearCheckInsForOtherMinistry(selected); }, [selected]);
  // The email itself never shows in the row (screens are checked for it); without a name the row keeps the part before the @.
  const displayName = name?.trim() || email.split("@")[0];
  const sectionKey = sectionLabel(pathname, workspace?.audience, undefined, { role: workspace?.role, features });
  // The ministry crumb opens the first page this viewer may use (a collaborator may hold no CRM area).
  const homeHref = selected ? resolveNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features })[0]?.items[0]?.href ?? `/workspaces/${selected}` : "/";
  // Unified menu: the last section opened in each destination is remembered per ministry (storage is a convenience; the server snapshot is empty so the first render matches).
  const memoryKey = `${selected ?? ""}.${memoryUser ?? ""}`;
  const lastRaw = useSyncExternalStore(subscribeLastSections, () => readLastSections(memoryKey), () => "");
  const last = useMemo(() => parseLastSections(lastRaw), [lastRaw]);
  const unified = unifiedNav && selected ? resolveUnifiedNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features, screen: "desktop", last }) : null;
  useEffect(() => {
    if (!unified || !selected) return;
    const next = withVisited(last, unified);
    if (next !== last) writeLastSections(memoryKey, next);
  }, [unified, selected, last, memoryKey]);
  const section = pathname === "/profile" ? t("profile") : unified?.section ? `${t(unified.destination!.label)} / ${t(unified.section.label)}` : sectionKey ? t(sectionKey) : t("workspaces");
  // The phone shell: with the unified menu the bottom bar holds the five destinations and the top row their sections (no page pill row); the section's other pages are the screen title's dropdown.
  const phone = phoneMenu && selected ? (unifiedNav ? resolveUnifiedPhoneNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname: navPath, features, last })
    : resolvePhoneNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features })) : null;
  const unifiedPhone = useMemo(() => unifiedNav && phone && selected ? resolveUnifiedNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features, screen: "phone", last }) : null,
    [unifiedNav, phone, selected, workspace?.role, workspace?.audience, pathname, features, last]);
  const dock = phone?.dock ? phone : null;
  // The desktop sidebar's Create button offers the phone's create menu, with the same role filtering.
  const createGroups = useMemo(() => phone?.create ?? (selected ? (unifiedNav ? resolveUnifiedPhoneNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname: navPath, features, last }) : resolvePhoneNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features })).create : []),
    [phone, selected, unifiedNav, workspace?.role, workspace?.audience, pathname, navPath, features, last]);
  // Every screen's content is a compact density region (globals.css). The social inbox keeps its own sizes while it is rebuilt separately.
  const comfortable = /\/social\/inbox(\/|$)/.test(pathname);
  // Phone header (prototype): section list pages show the avatar, the section pills and search; every other page shows back, its title in a pill and its actions.
  const pills = Boolean(dock?.tab && dock.tab.sections.length > 0);
  const swipe = useSectionSwipe(dock?.tab ?? null, pathname);
  const { attachSurface, attachPlaceholder, enabled: swipeEnabled } = swipe;
  async function signOut() {
    setBusy(true); setError("");
    try {
      const result = await signOutDevice();
      if (result === null) return; // kept: check-ins are still waiting to send
      if (result.error) setError(t("couldNotSignOutTryAgain"));
      else { router.replace("/sign-in"); router.refresh(); }
    } catch { setError(t("couldNotConnectPleaseTryAgain")); }
    finally { setBusy(false); }
  }
  const shell = <SidebarProvider defaultOpen={defaultOpen} data-hydrated={hydrated} className="h-dvh min-h-0 overflow-hidden bg-shell-canvas pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] has-data-[variant=inset]:bg-shell-canvas" style={{ "--sidebar-width": "272px", "--sidebar-width-icon": "48px" } as React.CSSProperties}>
    <WorkspaceTheme brandTheme={brandTheme} />
    {/* Not role=status: pages own that role for their own feedback, and the announcement is only for mode changes. */}
    {modeSwitcher && !unified && <div aria-live="polite" aria-atomic="true" data-mode-announcer className="sr-only">{announcement}</div>}
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{t("skipToContent")}</a>
    <Sidebar variant="floating" collapsible="icon" className="p-[8px]">
      <div ref={setNavigationContainer} role="complementary" aria-label={t("workspaceSidebar")} className="flex h-full min-h-0 flex-col">
        {!((modeSwitcher || unified) && selected) && <SidebarHeader className="gap-0 p-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:py-2">
          <SidebarMenu><SidebarMenuItem><SidebarMenuButton size="lg" asChild className="h-[52px] rounded-none hover:bg-transparent group-data-[collapsible=icon]:size-auto! group-data-[collapsible=icon]:p-0!"><Link href="/" className="flex h-[52px] items-center gap-1.5 pl-4 pr-3 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <Image src="/brand/harvest-logo.png" width={24} height={24} alt="" className="size-6 shrink-0 object-contain" />
            <span className="text-[17px] font-semibold text-sidebar-accent-foreground group-data-[collapsible=icon]:sr-only">{t("harvest")}</span>
          </Link></SidebarMenuButton></SidebarMenuItem></SidebarMenu>
        </SidebarHeader>}
        {unified ? <UnifiedNavigationView nav={unified} create={createGroups} />
        : modeSwitcher && selected ? <ModeNavigation selected={selected} workspace={workspace} pathname={pathname} features={features} create={createGroups} announce={setAnnouncement} />
        : <SidebarContent className="gap-0 pt-1"><nav aria-label={t("workspaceNavigation")}>
          <SidebarGroup className="px-[13px] py-0 group-data-[collapsible=icon]:px-0">
            <SidebarMenu className="gap-px"><NavigationLink href="/" active={!selected} label={t("workspaces")} icon={<Building2 aria-hidden="true" />} /></SidebarMenu>
          </SidebarGroup>
          {selected && resolveNavigation({ tenantId: selected, role: workspace?.role, audience: workspace?.audience, pathname, features }).map((group) => <NavigationGroup key={group.id} label={t(group.label)} icon={group.icon ? <group.icon aria-hidden="true" className="size-3.5" /> : undefined}>
            {group.items.map(({ id, href, active, label, icon: Icon }) => <NavigationLink key={id} href={href} active={active} label={t(label)} icon={<Icon aria-hidden="true" />} />)}
          </NavigationGroup>)}
        </nav></SidebarContent>}
        <SidebarFooter className="gap-1 border-t border-sidebar-border p-0 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:py-2">
          <div className="flex h-[52px] items-center gap-1 pl-4 pr-3 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0">
            <div className="flex min-w-0 flex-1 items-center gap-2 group-data-[collapsible=icon]:flex-none">
            <AccountMenu email={email} name={displayName} workspaces={workspaces} selected={selected} busy={busy} container={navigationContainer} onSignOut={() => void signOut()} />
            <span className="truncate text-[13px] font-medium text-sidebar-accent-foreground group-data-[collapsible=icon]:sr-only">{displayName}</span>
            </div>
            <ThemeToggle />
            <SidebarTrigger size="icon-responsive" className="shrink-0 text-sidebar-foreground [&_svg]:size-[17px] [&_svg]:stroke-[1.7]" />
          </div>
        </SidebarFooter>
      </div>
      <SidebarRail />
    </Sidebar>
    <SidebarInset data-phone-shell={phone ? (pills ? "list" : "page") : undefined} data-unified-phone={unifiedPhone ? "" : undefined} className="min-h-0 min-w-0 overflow-hidden lg:my-2 lg:mr-2 lg:rounded-xl lg:border">
      {/* With the phone menu on, below lg the header is the founder's prototype top bar: the account avatar (the profile menu), the open tab's
          section pills, the bell and a search button. No breadcrumb or sidebar trigger on the phone; desktop is unchanged (its own bell). */}
      <header data-shell-header className={cn("flex h-12 shrink-0 items-center gap-2 border-b px-4 lg:px-6", phone && "max-lg:h-auto max-lg:min-h-10 max-lg:gap-[9px] max-[399.98px]:gap-1! max-[399.98px]:px-3! max-lg:border-b-0 max-lg:px-3.5 max-lg:pt-2 max-lg:pb-3 max-lg:box-content max-lg:[&_[data-round]]:-my-0.5 max-lg:[&>[data-phone-account]]:-my-0.5", phone && pills && unifiedPhone && "max-lg:flex-wrap max-lg:gap-x-[10px] max-lg:gap-y-0 max-[399.98px]:gap-x-[10px]! max-[399.98px]:gap-y-0! max-lg:border-b max-lg:border-[var(--hv-line)] max-lg:bg-[var(--hv-header)] max-lg:px-[17px] max-[399.98px]:px-[17px]! max-lg:pt-[13px] max-lg:pb-0 max-lg:[&>[data-phone-account]]:-mx-[5px] max-lg:[&>[data-phone-account]]:-my-[0.5px] max-lg:[&_[data-round]]:-my-[0.5px] max-[365px]:px-[13px]!")}>
        {phone && !pills && <PhoneBackButton fallback={phone.section?.href ?? phone.tab?.href ?? `/workspaces/${selected}`} />}
        {phone && pills && <div data-phone-account className="flex shrink-0 lg:hidden"><AccountMenu email={email} name={displayName} workspaces={workspaces} selected={selected} busy={busy} container={null} side="bottom" onSignOut={() => void signOut()} /></div>}
        {/* The prototype's one-row header (founder, 18 Dec 2026): the profile menu, the open destination as the title, the bell and search on the right; the section pills drop to their own plain row under it. */}
        {phone && pills && dock?.tab && unifiedPhone && <span data-phone-destination className="min-w-0 flex-1 truncate text-[21px] leading-[43px] font-[680] tracking-[-0.7px] lg:hidden">{t(dock.tab.label)}</span>}
        <SidebarTrigger size="icon-responsive" className={cn("shrink-0", phone && "max-lg:hidden")} />
        <Breadcrumb className={cn("min-w-0", phone && "max-lg:hidden")}><BreadcrumbList className="flex-nowrap text-[13px]">
          {workspace && <><BreadcrumbItem className="min-w-0"><BreadcrumbLink asChild className="truncate"><IntentLink href={homeHref}>{workspace.name}</IntentLink></BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /></>}
          {unified?.section && unified.section.pages.length > 1
            // The current page is a real control here, so it is not BreadcrumbPage (a disabled link).
            ? <BreadcrumbItem className="font-medium text-foreground">{t(unified.destination!.label)} <span aria-hidden="true">{breadcrumbSlash}</span> <SectionPageMenu pages={unified.section.pages.map((page) => ({ ...page, label: t(page.label) }))} fallback={t(unified.section.label)} className="font-medium" /></BreadcrumbItem>
            : <BreadcrumbItem><BreadcrumbPage className="font-medium">{section}</BreadcrumbPage></BreadcrumbItem>}
        </BreadcrumbList></Breadcrumb>
        {pills && dock?.tab && <PhoneSectionPills tab={dock.tab} swipe={swipe} pageMenu={Boolean(unifiedPhone)} className={unifiedPhone ? "order-last mt-2 basis-full" : undefined} />}
        {phone && !pills && <PhonePageTitle pathname={pathname} />}
        <ShellHeaderSlot className={phone ? "max-lg:empty:hidden" : undefined} />
        {(header?.search || header?.actions || workspace) && <div className={cn("ml-auto flex min-w-0 items-center gap-2", phone && !header?.search && !header?.actions && "max-lg:hidden")}>
          {header?.search && <div role="search" aria-label={t("pageSearch")} data-shell-header-search className="min-w-0 max-w-64 flex-1">{header.search}</div>}
          {header?.actions && <div role="group" aria-label={t("pageActions")} data-shell-header-actions className="flex shrink-0 items-center gap-2">{header.actions}</div>}
          {workspace && <SidePaneAssistantButton className={phone ? "max-lg:hidden" : undefined} />}
          {workspace && <div className={cn("flex", phone && "max-lg:hidden")}><NotificationsMenu tenantId={workspace.tenantId} /></div>}
        </div>}
        {/* The bell (founder, 10 Dec 2026) sits between the section pills and the search, on the pages that show the pills. Below 370px the header's
            gaps narrow to 4px so the longest section names (Overview, Office, Ministry) still fit beside the four round buttons. */}
        {phone && pills && workspace && <PhoneNotifications tenantId={workspace.tenantId} />}
        {phone && pills && workspace && unifiedPhone && <SidePaneAssistantButton phone />}
        {phone && pills && <PhoneSearch tabs={phone.tabs} className={workspace ? "" : undefined} />}
        {/* Keeps the title pill centred when the page has no header actions (the prototype's 38px spacer). */}
        {phone && !pills && <span aria-hidden="true" className="size-11 shrink-0 lg:hidden [[data-shell-header-page]:not(:empty)~&]:hidden" />}
      </header>
      {/* Phone section swipe: sideways drags belong to the page, up-and-down and pinch stay with the browser. The pills it moves sit in the header. */}
      <main ref={attachSurface} id="main-content" data-section-swipe-surface={swipeEnabled ? "" : undefined} className={cn("min-h-0 flex-1 overflow-y-auto", swipeEnabled && "max-lg:touch-pan-y max-lg:touch-pinch-zoom")}>
        {/* Workspace screens use the full width beside the sidebar with compact gutters
            (16px, 24px from lg) that match the breadcrumb. Focused short forms opt into
            their own narrow width; the shell never centres or caps the content column. */}
        <div data-shell-content data-density={comfortable ? "comfortable" : "compact"} className={cn("w-full max-w-none p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:p-6 lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))]", dock && phoneDockPadding)}>
          {error && <Alert variant="destructive" className="mb-6"><AlertDescription>{error}</AlertDescription></Alert>}
          {children}
        </div>
      </main>
      {/* What a section swipe or pill tap shows until the new section has rendered, so the release never waits on the server. Rendered whenever
          the phone menu is, so a change never loses it. */}
      {dock && <SectionPlaceholder handle={attachPlaceholder} label={t("loadingSection")} />}
    </SidebarInset>
    <SidePane />
    {dock && <PhoneDock nav={dock} />}
  </SidebarProvider>;
  // Editors register their sidebar through this provider only when the shell-modes flag is on; otherwise they render their own step list.
  const withEditor = (modeSwitcher || unified) && selected ? <EditorProvider>{shell}</EditorProvider> : shell;
  // Phase 0 S5: one shared right-hand side pane on every ministry page (views open from the address; see src/lib/side-pane.ts).
  const withPane = <SidePaneProvider tenantId={workspace ? selected : undefined} switches={paneSwitches}>{withEditor}</SidePaneProvider>;
  return <SettingsProvider shell={{ email, name: displayName, onSignOut: () => void signOut(), signingOut: busy, tenantId: workspace ? selected : undefined, ministryName: workspace?.name, role: workspace?.role, audience: workspace?.audience, timeZone: workspace?.timeZone, brandTheme: workspace ? brandTheme : undefined, features, settings }}>
    {withPane}
    {/* The one "Limit reached" handler for every screen (plan-limit refusals from any API call). */}
    <PlanLimitListener canSeePlans={workspace?.role === "owner"} />
  </SettingsProvider>;
}
