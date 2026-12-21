/** Derived from Shadcn UI Kit item list-block7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { Newspaper } from "lucide-react";

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { AppTile } from "@/components/phone-nav/app-dock";
import { StatusBadge } from "@/components/status-badge";
import type { BlogStatus } from "@/lib/blog";
import type { StatusTone } from "@/lib/status-tone";
import type { BlogListRow } from "@/server/blog";

const tone: Record<BlogStatus, StatusTone> = { draft: "pending", scheduled: "info", published: "success" };

/**
 * Unified-phone Blog articles list: flat rows on the page surface with hairline dividers, the Website app tile (teal),
 * the article title stretched over the whole row to open the editor, the status badge and date on the muted line, and
 * the trailing 44px actions menu above the stretched link.
 */
export function BlogPhoneRows({
  rows,
  root,
  label,
  untitled,
  statusLabel,
  when,
  actions,
}: {
  rows: readonly BlogListRow[];
  root: string;
  label: string;
  untitled: string;
  statusLabel: (status: BlogStatus) => string;
  when: (row: BlogListRow) => string;
  actions: (row: BlogListRow) => React.ReactNode;
}) {
  return (
    <ItemGroup className="gap-0" role="list" aria-label={label} data-phone-rows="" data-blog-phone-rows="">
      {rows.map((row) => {
        const title = row.title || untitled;
        return (
          <div key={row.id} role="listitem" className="border-b last:border-b-0" data-article-row={row.id}>
            <Item size="sm" className="relative min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 hover:bg-accent/40">
              <AppTile app={{ icon: Newspaper, tone: "teal" }} className="size-10 rounded-xl [&>svg]:size-[18px]" />
              <ItemContent className="min-w-0 flex-1 gap-0.5">
                <ItemTitle className="w-full min-w-0 flex-nowrap gap-2 font-medium">
                  <Link
                    href={`${root}/${row.id}`}
                    className="min-w-0 truncate outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
                  >
                    {title}
                  </Link>
                </ItemTitle>
                <ItemDescription className="flex min-w-0 items-center gap-2 text-xs line-clamp-none">
                  <span className="shrink-0">
                    <StatusBadge tone={tone[row.status]} label={statusLabel(row.status)} dot />
                  </span>
                  <span className="min-w-0 truncate">{when(row)}</span>
                </ItemDescription>
              </ItemContent>
              <ItemActions className="relative z-10 gap-0.5">{actions(row)}</ItemActions>
            </Item>
          </div>
        );
      })}
    </ItemGroup>
  );
}
