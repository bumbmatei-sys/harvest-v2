/** Derived from Shadcn UI Kit item toggle6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { sectionAccent, sectionAccentClasses, type PhoneTab } from "@/lib/navigation";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { NavIcon } from "./nav-icon";

const holdMs = 500;
const moveTolerance = 10;
/**
 * One bottom tab. A tap opens the tab's first page; holding it (or right-click, or Arrow Up) opens a menu of the tab's sections when it has
 * more than one. The menu is anchored to a hidden trigger so a plain tap never opens it.
 */
function TabLink({ tab }: { tab: PhoneTab }) {
  const t = useTranslations("ComponentsAppShell");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const menu = tab.sections.length > 1;
  const label = t(tab.label);
  const clear = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; start.current = null; };
  useEffect(() => clear, []);
  return <li className="relative min-w-0 flex-1">
    <Link ref={linkRef} href={tab.href} aria-current={tab.active ? "page" : undefined} aria-keyshortcuts={menu ? "ArrowUp" : undefined} aria-haspopup={menu ? "menu" : undefined} aria-expanded={menu ? open : undefined} draggable={false}
      data-phone-tab={tab.id} data-state={tab.active ? "on" : "off"}
      className={cn("group flex h-11 w-full select-none items-center justify-center rounded-full text-xs font-medium outline-none [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "text-control-muted hover:text-control-foreground data-[state=on]:text-control-foreground")}
      onPointerDown={(event) => {
        held.current = false;
        if (!menu || event.button !== 0) return;
        start.current = { x: event.clientX, y: event.clientY };
        timer.current = setTimeout(() => { held.current = true; timer.current = null; setOpen(true); }, holdMs);
      }}
      onPointerMove={(event) => { if (start.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > moveTolerance) clear(); }}
      onPointerUp={clear} onPointerCancel={clear} onPointerLeave={clear}
      onClick={(event) => { if (held.current) { event.preventDefault(); held.current = false; } }}
      onContextMenu={(event) => { if (!menu) return; event.preventDefault(); clear(); setOpen(true); }}
      onKeyDown={(event) => { if (menu && event.key === "ArrowUp") { event.preventDefault(); setOpen(true); } }}>
      {/* Sizes measured from Instagram's floating bar (founder, 10 Dec 2026), at a 360 px wide phone: the whole 44 px row is the tap
          target; the visible selection pill is 56 x 30 with an 18 px icon. Icons only; the label stays for screen readers. */}
      <span className="flex h-[30px] w-14 items-center justify-center rounded-full transition-colors group-data-[state=on]:bg-control-selected group-data-[state=on]:shadow-[inset_0_0_0_1px_var(--control-ring)]">
        <NavIcon icon={tab.icon} active={tab.active} aria-hidden="true" className="size-[18px]" />
      </span>
      <span className="sr-only">{label}</span>
    </Link>
    {menu && <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger asChild><span aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute inset-0" /></DropdownMenuTrigger>
      <DropdownMenuContent aria-label={t("phoneTabSections", { tab: label })} side="top" align="center" sideOffset={8} collisionPadding={8} className="w-max min-w-0 rounded-2xl p-1.5"
        onCloseAutoFocus={(event) => { event.preventDefault(); linkRef.current?.focus(); }}>
        {/* As wide as its longest item, no heading (Eden reference 36); the menu keeps its accessible name. The open section sits on the control
            selection fill with a check at the end (prototype hold menu, FA-1); the others keep room for it so the width does not jump. */}
        {tab.sections.map((section, index) => <DropdownMenuItem key={section.id} aria-current={section.active ? "true" : undefined}
          className={cn("min-h-11 gap-3 rounded-xl px-3 text-sm", section.active && "bg-control-selected shadow-[inset_0_0_0_1px_var(--control-ring)]")} onSelect={() => router.push(section.href)}>
          {section.icon && <section.icon aria-hidden="true" className={sectionAccentClasses[sectionAccent(index)].icon} />}<span className="flex-1">{t(section.label)}</span>
          {section.active ? <Check aria-hidden="true" data-hold-current="" className="ms-3 size-4 text-control-foreground" /> : <span aria-hidden="true" className="ms-3 size-4" />}
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>}
  </li>;
}
/** The bottom tabs: a floating pill bar on the prototype's control surface and border (.hv-nav); the open tab on the control selection fill with its inset ring. */
export function PhoneTabBar({ tabs }: { tabs: PhoneTab[] }) {
  const t = useTranslations("ComponentsAppShell");
  return <nav aria-label={t("phoneMenu")} data-phone-tabs className="h-11 rounded-full border border-control-border bg-control/95 px-[5px] shadow-md backdrop-blur supports-[backdrop-filter]:bg-control/80">
    <ul className="flex h-full items-center">{tabs.map((tab) => <TabLink key={tab.id} tab={tab} />)}</ul>
  </nav>;
}
