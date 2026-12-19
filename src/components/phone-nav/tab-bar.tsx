/** Derived from Shadcn UI Kit item toggle6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { sectionAccent, sectionAccentClasses, type PhoneTab } from "@/lib/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { NavIcon } from "./nav-icon";
import { useTabBarGesture } from "./tab-bar-gesture";

/**
 * One bottom tab. A tap opens the tab's first page; holding it (or right-click, or Arrow Up) opens a menu of the tab's sections when it has
 * more than one. The menu is anchored to a hidden trigger so a plain tap never opens it. Pressing and sliding across the bar (tab-bar-gesture.ts)
 * moves the selection and the menu between tabs; the bar owns which menu is open and which tab the selection shows on while a finger slides.
 */
function TabLink({ tab, open, selected, onOpenChange, unified }: { tab: PhoneTab; open: boolean; selected: boolean; onOpenChange: (open: boolean) => void; unified: boolean }) {
  const t = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const linkRef = useRef<HTMLAnchorElement>(null);
  const menu = tab.sections.length > 1;
  const label = t(tab.label);
  return <li className={unified ? "relative w-[17%] min-w-0" : "relative min-w-0 flex-1"}>
    <Link ref={linkRef} href={tab.href} prefetch={false} aria-current={tab.active ? "page" : undefined} aria-keyshortcuts={menu ? "ArrowUp" : undefined} aria-haspopup={menu ? "menu" : undefined} aria-expanded={menu ? open : undefined} draggable={false}
      data-phone-tab={tab.id} data-state={selected ? "on" : "off"}
      className={unified ? cn("group relative flex h-11 w-full select-none items-center justify-center rounded-[24px] text-xs font-medium outline-none transition-colors [-webkit-touch-callout:none] before:absolute before:inset-x-0 before:inset-y-[2.5px] before:rounded-[24px] before:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "text-[var(--hv-nav-icon)] hover:text-[var(--hv-nav-active)] data-[state=on]:before:bg-[var(--hv-nav-active-bg)] data-[state=on]:text-[var(--hv-nav-active)]")
        : cn("group flex h-11 w-full select-none items-center justify-center rounded-full text-xs font-medium outline-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "text-control-muted hover:text-control-foreground data-[state=on]:text-control-foreground")}
      onKeyDown={(event) => { if (menu && event.key === "ArrowUp") { event.preventDefault(); onOpenChange(true); } }}>
      {/* Sizes measured from Instagram's floating bar (founder, 10 Dec 2026), at a 360 px wide phone: the whole 44 px row is the tap
          target; the visible selection pill is 56 x 30 with an 18 px icon. Icons only; the label stays for screen readers. */}
      {unified ? <NavIcon icon={tab.icon} active={selected} aria-hidden="true" className="relative size-[23px]" />
        : <span className="flex h-[30px] w-14 items-center justify-center rounded-full transition-colors group-data-[state=on]:bg-control-selected group-data-[state=on]:shadow-[inset_0_0_0_1px_var(--control-ring)]"><NavIcon icon={tab.icon} active={selected} aria-hidden="true" className="size-[18px]" /></span>}
      <span className="sr-only">{label}</span>
    </Link>
    {menu && <DropdownMenu open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenuTrigger asChild><span aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute inset-0" /></DropdownMenuTrigger>
      <DropdownMenuContent sheet={false} data-hold-menu={tab.id} aria-label={t("phoneTabSections", { tab: label })} side="top" align="center" sideOffset={8} collisionPadding={8} className="w-max min-w-0 rounded-2xl p-1.5"
        // The bar owns its menus (tab-bar-gesture.ts): a press on a tab is a hold, a slide or a tap there, never a tap outside this menu, or a
        // new press on the open tab would close its menu at once (founder's 14 Dec 2026 staging report).
        onInteractOutside={(event) => { const target = event.detail.originalEvent.target; if (target instanceof Element && target.closest("[data-phone-tab]")) event.preventDefault(); }}
        onCloseAutoFocus={(event) => {
          // A slide swaps this menu for the next tab's: focus stays in the new menu, or it would close at once (focus outside closes a menu).
          event.preventDefault();
          if (!document.querySelector("[data-hold-menu]")) linkRef.current?.focus();
        }}>
        {/* As wide as its longest item, no heading (Eden reference 36); the menu keeps its accessible name. The open section sits on the control
            selection fill with a check at the end (prototype hold menu, FA-1); the others keep room for it so the width does not jump. */}
        {tab.sections.map((section, index) => <DropdownMenuItem key={section.id} data-hold-item={section.id} aria-current={section.active ? "true" : undefined}
          className={cn("min-h-11 gap-3 rounded-xl px-3 text-sm", section.active && "bg-control-selected shadow-[inset_0_0_0_1px_var(--control-ring)]")} onSelect={() => router.push(section.href)}>
          {section.icon && <section.icon aria-hidden="true" className={sectionAccentClasses[sectionAccent(index)].icon} />}<span className="flex-1">{t(section.label)}</span>
          {section.active ? <Check aria-hidden="true" data-hold-current="" className="ms-3 size-4 text-control-foreground" /> : <span aria-hidden="true" className="ms-3 size-4" />}
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>}
  </li>;
}
/** The bottom tabs: a floating pill bar on the prototype's control surface and border (.hv-nav); the open tab on the control selection fill with its inset ring. */
export function PhoneTabBar({ tabs, unified = false }: { tabs: PhoneTab[]; unified?: boolean }) {
  const t = useTranslations("ComponentsAppShell");
  const { attachBar, openTab, setOpenTab, closeTab, preview } = useTabBarGesture(tabs);
  // touch-pan-y: the page still scrolls from a vertical swipe on the bar; sideways moves come to the bar's own gesture. Pinch-zoom still starts here.
  return <nav ref={attachBar} aria-label={t("phoneMenu")} data-phone-tabs className={unified ? "h-[58px] touch-pan-y touch-pinch-zoom rounded-[32px] border border-[var(--hv-nav-line)] bg-[var(--hv-nav)] px-[5px] shadow-[var(--hv-nav-shadow)]"
    : "h-11 touch-pan-y touch-pinch-zoom rounded-full border border-control-border bg-control/95 px-[5px] shadow-md backdrop-blur supports-[backdrop-filter]:bg-control/80"}>
    <ul className={unified ? "flex h-full items-center justify-around" : "flex h-full items-center"}>{tabs.map((tab) => <TabLink key={tab.id} tab={tab} unified={unified} open={openTab === tab.id}
      selected={preview === null ? tab.active : preview === tab.id} onOpenChange={(open) => (open ? setOpenTab(tab.id) : closeTab(tab.id))} />)}</ul>
  </nav>;
}
