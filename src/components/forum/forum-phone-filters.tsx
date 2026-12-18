/** Harvest-owned composition, no kit code of its own: the sort is the shared Button (outline) opening the shared DropdownMenu (dropdown-menu3, approved 2026-12-03), and the categories are product-list5's ChipRow (approved 2026-11-27), drawn at the compact phone density. Notes: docs/ui-sources.md, Harvest Mobile M20 rework. */
"use client";
import Link from "next/link";
import { ChevronDown, Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChipRow, type Chip } from "@/components/discover/discover-chips";

export type ForumSort = { id: string; label: string; href: string; active: boolean };

/**
 * The forum's one filter row on phones (Eden 25): a small sort button ("New") with its menu, a thin divider, then the categories as chips that scroll
 * sideways. Every chip and the sort stay 44px tap targets; only their visible pill is 32px (the compact density). Desktop keeps its own row.
 */
export function ForumPhoneFilters({ sortLabel, sortCurrent, categoriesLabel, sorts, chips }: { sortLabel: string; /** The sort button's name with the current sort. */ sortCurrent: string; categoriesLabel: string; sorts: ForumSort[]; chips: Chip[] }) {
  return <div data-density="compact" data-forum-phone-filters="" className="-mx-4 flex min-w-0 items-center lg:hidden">
    <ForumSortMenu sortLabel={sortLabel} sortCurrent={sortCurrent} sorts={sorts} className="ms-4" />
    <span aria-hidden="true" className="mx-1.5 h-5 w-px shrink-0 bg-border" />
    <ChipRow label={categoriesLabel} labelHidden chips={chips} className="mx-0 min-w-0 flex-1 ps-0 pe-4" />
  </div>;
}

/** The sort button with its menu (New, Best this week); also used by the community phone Forum next to Write. */
export function ForumSortMenu({ sortLabel, sortCurrent, sorts, className }: { sortLabel: string; sortCurrent: string; sorts: ForumSort[]; className?: string }) {
  const current = sorts.find((sort) => sort.active) ?? sorts[0];
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="responsive" className={cn("shrink-0 rounded-full", className)} aria-label={sortCurrent} data-forum-sort="">
          {current.label}<ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} collisionPadding={8} className="w-max min-w-44 rounded-2xl p-1.5" aria-label={sortLabel}>
        {sorts.map((sort) => <DropdownMenuItem key={sort.id} asChild className="min-h-11 gap-3 rounded-xl px-3 text-sm">
          <Link href={sort.href} prefetch={false} aria-current={sort.active ? "page" : undefined}>
            <Check aria-hidden="true" className={sort.active ? "" : "invisible"} />{sort.label}
          </Link>
        </DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
