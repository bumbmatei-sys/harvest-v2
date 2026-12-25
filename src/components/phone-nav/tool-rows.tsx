/** Harvest-owned layout on the shadcn `Item` primitive: the one flat row of every ministry tool list (founder's navigation reference `.line`). No kit code; notes in docs/ui-sources.md. */
"use client";
import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, Ellipsis } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export type ToolRow = {
  id: string;
  title: string;
  /** The muted line under the title, joined with " · " ("Instagram · Draft"). Empty parts are dropped. */
  subtitle?: readonly ReactNode[];
  /** The row opens a page (a link) or a full-screen detail (a button); with neither it is not openable. The whole row is the tap target. */
  href?: string;
  onOpen?: () => void;
  openLabel?: string;
  /** Only the title is the link or button (stretched over the row), for a label that does not repeat the muted line. */
  titleOnly?: boolean;
  /** What the row ends with instead of the chevron: a badge and a chevron, an amount, a bookmark. Not interactive. */
  end?: ReactNode;
  /** A control of the row's own, in the chevron's place. */
  actions?: ReactNode;
  /**
   * The row's other actions: a long press (or the keyboard context key) opens them in the sheet, so the row itself ends in the chevron. A row that
   * opens nothing (no `href`, no `onOpen`) opens them on a tap instead and ends in •••.
   */
  options?: readonly PhoneAction[];
  /** The accessible name of the keyboard and screen reader button that opens `options`. */
  optionsLabel?: string;
  /** Draws instead of the app tile (a product cover, a file preview). */
  media?: ReactNode;
  /**
   * The row from 768px (drawn, missing screens "tnews"): its own picture and muted line, columns at the end (a date, a status tag) and, with `options`, a
   * ••• button that opens them. Below 768px the row stays the phone's.
   */
  wide?: { media?: ReactNode; subtitle?: ReactNode; meta?: ReactNode; tag?: ReactNode };
  data?: Record<`data-${string}`, string>;
  /** On the title link of a row whose title alone is the link. */
  linkData?: Record<`data-${string}`, string>;
  onNavigate?: React.MouseEventHandler<HTMLAnchorElement>;
};

const separator = " · ";
const holdMs = 500;
const stretch = "min-w-0 truncate text-start outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50";

/** Flat rows on the page surface with a hairline between them: a small tile of the tool's own app, the name, a muted line and a chevron. */
export function ToolRows({ app, label, rows, className, ...props }: { app: string; label: string; rows: readonly ToolRow[] } & Omit<React.ComponentProps<typeof ItemGroup>, "children">) {
  const t = useTranslations("ComponentsAppShell");
  const tile = phoneAppPresentation(app);
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const hold = useRef<{ timer?: number; x: number; y: number; fired: boolean }>({ x: 0, y: 0, fired: false });
  const cancel = () => window.clearTimeout(hold.current.timer);
  const open = rows.find((row) => row.id === optionsFor);
  const gestures = (row: ToolRow) => row.options?.length ? {
    onPointerDown: (event: React.PointerEvent) => {
      cancel();
      hold.current = { x: event.clientX, y: event.clientY, fired: false };
      if (event.pointerType !== "mouse") hold.current.timer = window.setTimeout(() => { hold.current.fired = true; setOptionsFor(row.id); }, holdMs);
    },
    onPointerMove: (event: React.PointerEvent) => { if (Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > 10) cancel(); },
    onPointerUp: cancel, onPointerLeave: cancel, onPointerCancel: cancel,
    onContextMenu: (event: React.MouseEvent) => { event.preventDefault(); cancel(); setOptionsFor(row.id); },
    // The press that opened the sheet must not also open the row.
    onClickCapture: (event: React.MouseEvent) => { if (hold.current.fired) { event.preventDefault(); event.stopPropagation(); hold.current.fired = false; } },
  } : {};
  return (<>
    <ItemGroup role="list" aria-label={label} data-phone-rows="" data-tool-rows="" className={cn("gap-0 has-data-[size=sm]:gap-0", className)} {...props}>
      {rows.map((row) => {
        const parts = (row.subtitle ?? []).filter((part) => part !== null && part !== undefined && part !== false && part !== "");
        const opens = Boolean(row.href || row.onOpen);
        const menu = !opens && Boolean(row.options?.length);
        // The whole row is the link or the button, unless it holds a control of its own.
        // A wide row with options ends in its own ••• button, so only the title is the link there.
        const whole = !row.actions && !row.titleOnly && opens && !(row.wide && row.options?.length);
        const title = menu ? <button type="button" data-row-options="" onClick={() => setOptionsFor(row.id)} aria-label={row.optionsLabel ?? t("toolRows.options", { name: row.title })} className={stretch}>{row.title}</button>
          : whole || !opens ? <span className="min-w-0 truncate">{row.title}</span>
          : row.href ? <Link href={row.href} prefetch={false} onClick={row.onNavigate} aria-label={row.openLabel} className={stretch} {...row.linkData}>{row.title}</Link>
          : <button type="button" onClick={row.onOpen} aria-label={row.openLabel} className={stretch}>{row.title}</button>;
        const body = <>
          {row.wide?.media ? <><span className="contents md:hidden">{row.media ?? <AppTile app={tile} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />}</span><span aria-hidden="true" className="size-14 shrink-0 overflow-hidden rounded-xl max-md:hidden">{row.wide.media}</span></>
            : row.media ?? <AppTile app={tile} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />}
          <ItemContent className="min-w-0 flex-1 gap-[3px]">
            <ItemTitle className={cn("w-full min-w-0 flex-nowrap text-sm leading-[1.4] font-medium", row.wide && "md:text-[15px] md:font-semibold")}>{title}</ItemTitle>
            {row.wide?.subtitle && <ItemDescription className="line-clamp-1 text-xs leading-[1.4] max-md:hidden">{row.wide.subtitle}</ItemDescription>}
            {parts.length > 0 && <ItemDescription className={cn("line-clamp-1 text-xs leading-[1.4]", row.wide && "md:hidden")}>
              {parts.map((part, index) => <span key={index}>{index > 0 && separator}{part}</span>)}
            </ItemDescription>}
          </ItemContent>
          {row.wide && <ItemActions className="shrink-0 gap-6 text-sm text-muted-foreground max-md:hidden">{row.wide.meta && <span className="tabular-nums">{row.wide.meta}</span>}{row.wide.tag && <span className="flex w-24 justify-center">{row.wide.tag}</span>}</ItemActions>}
          {row.actions ? <ItemActions className="relative z-10 shrink-0 gap-0.5">{row.actions}</ItemActions>
            : (row.end || opens || menu) && <ItemActions className={cn("shrink-0 gap-2 text-xs text-muted-foreground", row.wide && "md:hidden")}>{row.end ?? (menu ? <Ellipsis aria-hidden="true" className="size-[15px]" /> : <ChevronRight aria-hidden="true" className="size-[15px] rtl:rotate-180" />)}</ItemActions>}
          {row.wide && !!row.options?.length && <ItemActions className="relative z-10 shrink-0 max-md:hidden">
            <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={row.optionsLabel ?? t("toolRows.options", { name: row.title })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">{row.options.filter((action) => !action.hidden).map((action) => {
                const Icon = action.icon, content = <>{Icon && <Icon aria-hidden="true" />}{action.label}</>;
                return action.href ? <DropdownMenuItem key={action.id} asChild className="min-h-11" variant={action.destructive ? "destructive" : "default"}><Link href={action.href} {...(action.external ? { target: "_blank", rel: "noopener" } : {})}>{content}</Link></DropdownMenuItem>
                  : <DropdownMenuItem key={action.id} className="min-h-11" variant={action.destructive ? "destructive" : "default"} onSelect={() => action.onSelect?.()}>{content}</DropdownMenuItem>;
              })}</DropdownMenuContent></DropdownMenu>
          </ItemActions>}
        </>;
        const shape = "relative min-h-[55px] w-full flex-nowrap gap-[11px] rounded-none border-0 px-0 py-2 text-start hover:bg-accent/40";
        return (
          <div key={row.id} role="listitem" className={cn("relative border-b border-[var(--hv-row-line)] last:border-b-0", row.options?.length && "select-none [-webkit-touch-callout:none]")} {...row.data} {...gestures(row)}>
            {!whole ? <Item size="sm" className={shape}>{body}</Item>
              : <Item size="sm" asChild className={shape}>
                {row.href ? <Link href={row.href} prefetch={false} onClick={row.onNavigate} aria-label={row.openLabel}>{body}</Link>
                  : <button type="button" onClick={row.onOpen} aria-label={row.openLabel}>{body}</button>}
              </Item>}
            {!menu && !!row.options?.length && <button type="button" data-row-options="" aria-label={row.optionsLabel ?? t("toolRows.options", { name: row.title })} onClick={() => setOptionsFor(row.id)}
              className={cn("sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:inset-y-0 focus-visible:end-6 focus-visible:z-20 focus-visible:my-auto focus-visible:grid focus-visible:size-11 focus-visible:place-items-center focus-visible:rounded-md focus-visible:bg-popover focus-visible:ring-[3px] focus-visible:ring-ring/50", row.wide && "md:hidden")}>
              <Ellipsis aria-hidden="true" className="size-5" />
            </button>}
          </div>
        );
      })}
    </ItemGroup>
    <PhoneSheet open={Boolean(open)} onOpenChange={(value) => { if (!value) setOptionsFor(null); }}>
      {open && <PhoneSheetContent title={open.title} closeLabel={t("phoneBack")} data-row-options-sheet="">
        <div className="flex flex-col">
          {(open.options ?? []).filter((action) => !action.hidden).map((action) => {
            const Icon = action.icon, cls = cn(phoneSheetOption, action.destructive && "text-destructive");
            const content = <>{Icon && <Icon aria-hidden="true" />}{action.label}</>;
            return action.href
              ? <Link key={action.id} href={action.href} {...(action.external ? { target: "_blank", rel: "noopener" } : {})} className={cls} onClick={() => setOptionsFor(null)}>{content}</Link>
              : <button key={action.id} type="button" className={cls} onClick={() => { setOptionsFor(null); action.onSelect?.(); }}>{content}</button>;
          })}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </>);
}
