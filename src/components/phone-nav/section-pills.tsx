/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, ChartColumn, Check, ChevronDown, Heart, Table, Target, Upload, UsersRound, type LucideIcon } from "lucide-react";
import type { PhoneSection, PhoneTab } from "@/lib/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { SectionSwipe } from "./section-swipe";
import { PhoneSectionPillsEarlier } from "./section-pills-earlier";

/**
 * The open destination's sections as the phone's underline tabs (founder's People reference, 18 Dec 2026): 45px tall, 13px, muted; the open one in the text colour at
 * weight 650 with a 2.5px bar under it. The row is spaced across the width and scrolls sideways when the names do not fit. With `swipe`, one bar slides between the
 * tabs (it follows a sideways swipe of the content, see section-swipe.ts); until it is measured the open tab carries its own bar. A section with other pages makes its
 * open tab the page menu ("People ▾"): tapping it lists the section's pages with an icon each, the open one checked; tapping another tab switches section.
 */
const tab = "relative flex h-[45px] min-w-11 shrink-0 items-center gap-1 px-px text-[13px] font-medium tracking-[-0.2px] whitespace-nowrap text-[var(--hv-tab)] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-[15px]";
const tabOpen = "font-[650] text-[var(--hv-tab-active)] after:absolute after:inset-x-0 after:bottom-0 after:h-[2.5px] after:rounded-[4px] after:bg-[var(--hv-underline)] group-data-[indicator=ready]/pills:after:hidden";

/** The page menu's icons from the founder's reference (the registry's own icons stay for every other menu). */
const menuIcons: Record<string, LucideIcon> = { people: UsersRound, companies: Building2, pipelines: Table, volunteers: Heart, imports: Upload, newsletterAudience: Target, crmReports: ChartColumn };

function SectionTab({ section, index, pageMenu, select }: { section: PhoneSection; index: number; pageMenu: boolean; select?: SectionSwipe["select"] }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  const menu = pageMenu && section.active && section.items.length > 1;
  const current = section.items.find((item) => item.active);
  const name = t(menu ? (current?.label ?? section.label) : section.label);
  const toolsAt = section.toolsFrom ? section.items.findIndex((item) => item.id === section.toolsFrom) : -1;
  // One element for every state of the tab (a link; the open one with a page menu also opens it on a tap), so a keyboard user keeps focus when the tab becomes the open one.
  return <li className="relative shrink-0">
    <Link href={section.href} prefetch={false} aria-current={section.active ? "page" : undefined} data-phone-section-segment="" data-section-pill={index} data-section-page-menu={menu ? "" : undefined}
      aria-haspopup={menu ? "menu" : undefined} aria-expanded={menu ? open : undefined} aria-label={menu ? t("navChoosePage", { page: name }) : undefined} data-state={menu ? (open ? "open" : "closed") : undefined}
      onClick={(event) => { if (menu) { event.preventDefault(); setOpen((value) => !value); } else select?.(index, event); }} className={cn(tab, section.active && tabOpen, "group/tab")}>
      <span>{name}</span>{menu && <ChevronDown aria-hidden="true" className="transition-transform duration-200 group-data-[state=open]/tab:rotate-180" />}
    </Link>
    {menu && <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild><span aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute inset-0" /></DropdownMenuTrigger>
      <DropdownMenuContent sheetTitle={t(section.label)} align="center" collisionPadding={16} sideOffset={6} className="w-[226px] rounded-[17px] border-[var(--hv-menu-line)] bg-[var(--hv-menu)] p-1.5 shadow-[var(--hv-menu-shadow)]"
        onInteractOutside={(event) => { const target = event.detail.originalEvent.target; if (target instanceof Element && target.closest("[data-section-page-menu]")) event.preventDefault(); }}>
        {section.items.map((item, at) => <div key={item.id}>
          {at === toolsAt && at > 0 && <DropdownMenuSeparator className="mx-2 my-[5px] bg-[var(--hv-line)]" />}
          <DropdownMenuItem asChild className={cn("h-[45px] gap-3 rounded-[10px] px-3 text-sm focus:bg-[var(--hv-menu-chosen)]", item.active && "bg-[var(--hv-menu-chosen)] font-semibold")}>
            <Link href={item.href} prefetch={false} aria-current={item.active ? "page" : undefined}>
              {(() => { const Icon = menuIcons[item.id] ?? item.icon; return <Icon aria-hidden="true" className="!size-[18px] text-[var(--hv-menu-icon)]" />; })()}<span className="flex-1">{t(item.label)}</span>
              {item.active && <Check aria-hidden="true" className="!size-[18px] text-[var(--hv-blue)]" />}
            </Link>
          </DropdownMenuItem>
        </div>)}
      </DropdownMenuContent>
    </DropdownMenu>}
  </li>;
}

export function PhoneSectionPills({ tab: destination, swipe, className, pageMenu = false }: { tab: PhoneTab; swipe?: SectionSwipe; className?: string; /** The unified menu: the open tab is the section's page menu. */ pageMenu?: boolean }) {
  const t = useTranslations("ComponentsAppShell");
  if (!destination.sections.length) return null;
  // The earlier menus (HARVEST_UNIFIED_NAV=disabled) keep their own pill row, as before.
  if (!pageMenu) return <PhoneSectionPillsEarlier tab={destination} swipe={swipe} />;
  const { attachList, attachIndicator, select } = swipe ?? {};
  return <nav aria-label={t("phoneSections")} data-phone-sections className={cn("min-w-0 flex-1 lg:hidden", className)}>
    <ul ref={attachList} className={cn("group/pills relative flex h-[45px] items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", destination.sections.length > 3 ? "justify-between gap-2" : "justify-start gap-6")}>
      {attachIndicator && <li ref={attachIndicator} aria-hidden="true" data-section-indicator
        className="pointer-events-none absolute bottom-0 left-0 h-[2.5px] origin-left rounded-[4px] bg-[var(--hv-underline)] opacity-0 group-data-[indicator=ready]/pills:opacity-100" />}
      {destination.sections.map((section, index) => <SectionTab key={section.id} section={section} index={index} pageMenu={pageMenu} select={select} />)}
    </ul>
  </nav>;
}
