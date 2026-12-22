/** Harvest-owned layout on the shadcn `Item` primitive: the one flat row of every ministry tool list (founder's navigation reference `.line`, 19 Dec 2026). No kit code; notes in docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export type ToolRow = {
  id: string;
  title: string;
  /** The muted line under the title, joined with " · " ("Instagram · Draft"). Empty parts are dropped. */
  subtitle?: readonly React.ReactNode[];
  /** The row opens a page (a link) or a full-screen detail (a button); with neither it is not openable. The whole row is the tap target. */
  href?: string;
  onOpen?: () => void;
  openLabel?: string;
  /** Only the title is the link or button (stretched over the row), for a label that does not repeat the muted line. */
  titleOnly?: boolean;
  /** The row's own menu. It takes the chevron's place. */
  actions?: React.ReactNode;
  /** Draws instead of the app tile (a product cover, a file preview). */
  media?: React.ReactNode;
  data?: Record<`data-${string}`, string>;
  /** On the title link of a row that has a menu. */
  linkData?: Record<`data-${string}`, string>;
  onNavigate?: React.MouseEventHandler<HTMLAnchorElement>;
};

const separator = " · ";
const stretch = "min-w-0 truncate text-start outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50";

/** Flat rows on the page surface with a hairline between them: a small tile of the tool's own app, the name, a muted line, and a chevron or the row menu. */
export function ToolRows({ app, label, rows, className, ...props }: { app: string; label: string; rows: readonly ToolRow[] } & Omit<React.ComponentProps<typeof ItemGroup>, "children">) {
  const tile = phoneAppPresentation(app);
  return (
    <ItemGroup role="list" aria-label={label} data-phone-rows="" data-tool-rows="" className={cn("gap-0 has-data-[size=sm]:gap-0", className)} {...props}>
      {rows.map((row) => {
        const parts = (row.subtitle ?? []).filter((part) => part !== null && part !== undefined && part !== false && part !== "");
        // Without a menu the whole row is the link or the button; with one, the title stretches over the row and the menu sits above it.
        const whole = !row.actions && !row.titleOnly && Boolean(row.href || row.onOpen);
        const title = whole || !(row.href || row.onOpen) ? <span className="min-w-0 truncate">{row.title}</span>
          : row.href ? <Link href={row.href} prefetch={false} onClick={row.onNavigate} aria-label={row.openLabel} className={stretch} {...row.linkData}>{row.title}</Link>
          : <button type="button" onClick={row.onOpen} aria-label={row.openLabel} className={stretch}>{row.title}</button>;
        const body = <>
          {row.media ?? <AppTile app={tile} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />}
          <ItemContent className="min-w-0 flex-1 gap-[3px]">
            <ItemTitle className="w-full min-w-0 flex-nowrap text-sm leading-[1.4] font-medium">{title}</ItemTitle>
            {parts.length > 0 && <ItemDescription className="line-clamp-1 text-xs leading-[1.4]">
              {parts.map((part, index) => <span key={index}>{index > 0 && separator}{part}</span>)}
            </ItemDescription>}
          </ItemContent>
          {row.actions ? <ItemActions className="relative z-10 shrink-0 gap-0.5">{row.actions}</ItemActions>
            : (row.href || row.onOpen) && <ItemActions><ChevronRight aria-hidden="true" className="size-[15px] text-muted-foreground rtl:rotate-180" /></ItemActions>}
        </>;
        const shape = "relative min-h-14 w-full flex-nowrap gap-[11px] rounded-none border-0 px-0 py-2 text-start hover:bg-accent/40";
        return (
          <div key={row.id} role="listitem" className="border-b border-[var(--hv-row-line)] last:border-b-0" {...row.data}>
            {!whole ? <Item size="sm" className={shape}>{body}</Item>
              : <Item size="sm" asChild className={shape}>
                {row.href ? <Link href={row.href} prefetch={false} onClick={row.onNavigate} aria-label={row.openLabel}>{body}</Link>
                  : <button type="button" onClick={row.onOpen} aria-label={row.openLabel}>{body}</button>}
              </Item>}
          </div>
        );
      })}
    </ItemGroup>
  );
}
