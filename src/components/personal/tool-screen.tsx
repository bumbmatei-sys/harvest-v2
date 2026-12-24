/** Harvest-owned composition of shadcn parts (InputGroup, Button) with the shared HomeGroup, PhoneListHead, PhoneMoreSheet and AppTile; no new kit code. Layout source: docs/design/reference/navigation/missing-screens-reference.html (Personal tool screens). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { ChevronRight, Plus, Search } from "lucide-react";
import { EarlyTap } from "@/components/early-tap";
import { Button } from "@/components/ui/button";
import { HomeGroup } from "@/components/home/home-group";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import type { PhoneApp } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/**
 * The top of a personal tool screen on phones, as the navigation reference draws it: the header band with the search and, when the screen has
 * real actions, the ••• sheet. It is the shared phone list header, so the rest of the screen (chips, cards, groups) follows as its children.
 */
export function ToolScreen({ search, more, moreTitle, add, trailing, children, ...props }: {
  search?: { value: string; onChange: (value: string) => void; label: string; placeholder: string };
  more?: readonly PhoneAction[]; moreTitle: string;
  /** One button of the screen's own beside the search, instead of the ••• sheet (Ministers' filters). */ trailing?: React.ReactNode;
  /** The screen's own add, hidden on phones and run from the ••• sheet. */ add?: { label: string; onClick: () => void };
  children: ReactNode;
} & Omit<React.ComponentProps<"div">, "children">) {
  const actions = (more ?? []).filter((action) => !action.hidden);
  return <div data-phone-shell="list" data-unified-phone="" {...props}>
    <PhoneListHead className="flex min-w-0 flex-col gap-4">
      {/* With nothing beside it the search takes the whole row. */}
      {search && <div role="search" className={cn("min-w-0 lg:hidden", actions.length === 0 && !add && "col-span-full!")} {...phoneListSlot("lead")}>
        <InputGroup className="h-11 w-full">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" className="h-11" aria-label={search.label} placeholder={search.placeholder} value={search.value} maxLength={120} onChange={(event) => search.onChange(event.target.value)} />
        </InputGroup>
      </div>}
      {trailing && <div className="flex justify-end lg:hidden" {...phoneListSlot("actions")}>{trailing}</div>}
      {(actions.length > 0 || add) && <div className="flex justify-end lg:hidden" {...phoneListSlot("actions")}>
        {add && <Button type="button" data-list-add="" aria-label={add.label} onClick={add.onClick} className="hidden"><Plus aria-hidden="true" /></Button>}
        <PhoneMoreSheet title={moreTitle} actions={actions} />
      </div>}
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </PhoneListHead>
  </div>;
}

/** A tool screen's foldable block: the Home's group with a full-width rule. Phones only draw its heading and +; desktop shows the content alone. */
export function ToolGroup({ title, add, children }: { title: string; add?: { label: string; onClick: () => void }; children: ReactNode }) {
  const [open, setOpen] = useState(true), id = useId();
  return <div className="lg:[&>section]:mx-0 lg:[&>section]:border-0 lg:[&>section]:p-0 lg:[&>section>div:first-child]:hidden" data-tool-group="">
    <HomeGroup id={id} title={title} open={open} onOpenChange={setOpen} action={add}>{children}</HomeGroup>
  </div>;
}

const rowClass = "flex min-h-[65px] w-full items-center gap-[11px] py-2 text-left outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";

/** The rows of a tool screen: separated by hairlines, each an app tile, a title, a one-line subtitle and what the row ends with. */
export function ToolRows({ label, children }: { label: string; children: ReactNode }) {
  return <ul aria-label={label} className="flex min-w-0 flex-col divide-y divide-[var(--hv-row-line,var(--border))]">{children}</ul>;
}

export function ToolRow({ app, picture, title, titleClassName, subtitle, end, href, onOpen, data, compact = false }: {
  app: Pick<PhoneApp, "icon" | "tone">; /** The thing's own picture, instead of the app tile. */ picture?: ReactNode; title: string; titleClassName?: string; subtitle: string; /** Default: a chevron. */ end?: ReactNode;
  href?: string; onOpen?: () => void; /** The reference's small list line: a 24px tile in a 56px row. */ compact?: boolean; /** Test hooks and state the screen keeps on the row. */ data?: Record<string, string | boolean>;
}) {
  const body = <>
    {picture ?? <AppTile app={app} className={compact ? "size-6 rounded-[7px] [&_svg]:size-3.5" : "size-8 rounded-[9px]"} />}
    <span className="min-w-0 flex-1">
      <span className={cn("block truncate text-sm font-[550] leading-[1.4]", titleClassName)}>{title}</span>
      <span className="mt-1 block truncate text-xs text-muted-foreground">{subtitle}</span>
    </span>
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">{end ?? <ChevronRight aria-hidden="true" className="size-4" />}</span>
  </>;
  const row = compact ? cn(rowClass, "min-h-14") : rowClass;
  return <li>{href
    ? <Link href={href} prefetch={false} className={row} {...data}>{body}</Link>
    : <EarlyTap><button type="button" onClick={onOpen} className={row} {...data}>{body}</button></EarlyTap>}</li>;
}

/** The sheet's card (the reference's `.panel`): what is open, in a bordered block above its actions. */
export function SheetPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("space-y-1.5 rounded-[15px] border border-[var(--hv-line,var(--border))] bg-card p-[15px]", className)}>{children}</div>;
}

/** The sheet's two button looks. */
export const sheetPrimary = "h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40";
export const sheetSecondary = "h-12 w-full rounded-[13px] text-sm font-semibold";
