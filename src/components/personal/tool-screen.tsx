/** Harvest-owned composition of shadcn parts (InputGroup, Collapsible, Button) with the shared PhoneListHead, PhoneMoreSheet and AppTile; no new kit code. Layout source: docs/design/reference/navigation/missing-screens-reference.html (Personal tool screens). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

/**
 * The top of a personal tool screen on phones, as the navigation reference draws it: the header band with the search and, when the screen has
 * real actions, the ••• sheet. It is the shared phone list header, so the rest of the screen (chips, cards, groups) follows as its children.
 */
export function ToolScreen({ search, more, moreTitle, add, children, ...props }: {
  search?: { value: string; onChange: (value: string) => void; label: string; placeholder: string };
  more?: readonly PhoneAction[]; moreTitle: string;
  /** The screen's own add, hidden on phones and run from the ••• sheet. */ add?: { label: string; onClick: () => void };
  children: ReactNode;
} & Omit<React.ComponentProps<"div">, "children">) {
  const actions = (more ?? []).filter((action) => !action.hidden);
  return <div data-phone-shell="list" data-unified-phone="" {...props}>
    <PhoneListHead className="flex min-w-0 flex-col gap-4">
      {search && <div role="search" className="min-w-0 lg:hidden" {...phoneListSlot("lead")}>
        <InputGroup className="h-11 w-full">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" className="h-11" aria-label={search.label} placeholder={search.placeholder} value={search.value} maxLength={120} onChange={(event) => search.onChange(event.target.value)} />
        </InputGroup>
      </div>}
      {(actions.length > 0 || add) && <div className="flex justify-end lg:hidden" {...phoneListSlot("actions")}>
        {add && <Button type="button" data-list-add="" aria-label={add.label} onClick={add.onClick} className="hidden"><Plus aria-hidden="true" /></Button>}
        <PhoneMoreSheet title={moreTitle} actions={actions} />
      </div>}
      {/* The phone grid drops children's margins, so the space under the header band is this box's padding. */}
      <div className="flex min-w-0 flex-col gap-4 max-lg:pt-7">{children}</div>
    </PhoneListHead>
  </div>;
}

/** A titled block of a tool screen: a full-width rule, the title that folds it (with its chevron), an optional round add, then the content. */
export function ToolGroup({ title, add, children }: { title: string; add?: { label: string; onClick: () => void }; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return <Collapsible asChild open={open} onOpenChange={setOpen}>
    <section className="-mx-4 border-t border-[var(--hv-row-line,var(--border))] px-4 pt-2 lg:mx-0 lg:px-0" data-tool-group="">
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 flex-1">
          <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-1.5 rounded-[10px] text-left text-[13px] font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className="truncate">{title}</span>{open ? <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />}
          </CollapsibleTrigger>
        </h2>
        {add && <Button type="button" variant="ghost" size="icon" className="-me-2 size-11 rounded-full text-muted-foreground" aria-label={add.label} onClick={add.onClick} data-tool-add=""><Plus aria-hidden="true" className="size-[18px]" /></Button>}
      </div>
      <CollapsibleContent>{children}</CollapsibleContent>
    </section>
  </Collapsible>;
}

const rowClass = "flex min-h-[65px] w-full items-center gap-[11px] py-2 text-left outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";

/** The rows of a tool screen: separated by hairlines, each an app tile, a title, a one-line subtitle and what the row ends with. */
export function ToolRows({ label, children }: { label: string; children: ReactNode }) {
  return <ul aria-label={label} className="flex min-w-0 flex-col divide-y divide-[var(--hv-row-line,var(--border))]">{children}</ul>;
}

export function ToolRow({ app, title, titleClassName, subtitle, end, href, onOpen, data }: {
  app: { icon: LucideIcon; tone: PhoneTone }; title: string; titleClassName?: string; subtitle: string; /** Default: a chevron. */ end?: ReactNode;
  href?: string; onOpen?: () => void; /** Test hooks and state the screen keeps on the row. */ data?: Record<string, string | boolean>;
}) {
  const body = <>
    <AppTile app={app} className="size-8 rounded-[9px]" />
    <span className="min-w-0 flex-1">
      <span className={cn("block truncate text-sm font-[550] leading-[1.4]", titleClassName)}>{title}</span>
      <span className="mt-1 block truncate text-xs text-muted-foreground">{subtitle}</span>
    </span>
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">{end ?? <ChevronRight aria-hidden="true" className="size-4" />}</span>
  </>;
  return <li>{href
    ? <Link href={href} prefetch={false} className={rowClass} {...data}>{body}</Link>
    : <button type="button" onClick={onOpen} className={rowClass} {...data}>{body}</button>}</li>;
}

/** The sheet's card (the reference's `.panel`): what is open, in a bordered block above its actions. */
export function SheetPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("space-y-1.5 rounded-[15px] border border-[var(--hv-line,var(--border))] bg-card p-[15px]", className)}>{children}</div>;
}

/** The sheet's two button looks. */
export const sheetPrimary = "h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40";
export const sheetSecondary = "h-12 w-full rounded-[13px] text-sm font-semibold";
