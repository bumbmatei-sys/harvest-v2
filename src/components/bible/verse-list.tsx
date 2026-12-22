/** Derived from Shadcn UI Kit item list-block28 (premium), registry retrieved 2026-12-12, approved 2026-12-12 (Bible reader, approved 12 Dec with founder changes). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { CalendarDays, Search } from "lucide-react";

import { cn } from "@/lib/utils";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { BibleSnippet } from "@/lib/bible/types";
import type { PhoneTone } from "@/lib/phone-apps";
import type { LucideIcon } from "lucide-react";

export type VerseListItem = {
  id: string; href: string; title: string; icon?: React.ReactNode;
  /** The verse text or the reflection, two lines at most. */ text?: string; snippet?: BibleSnippet;
  date?: string; badges?: readonly string[];
  /** Phones: the personal tools' coloured tile in place of the plain icon, with an optional colour dot (a highlight's). */ tile?: { icon: LucideIcon; tone: PhoneTone; dot?: string };
};

/** The text with the matched words marked. */
export function MarkedText({ snippet }: { snippet: BibleSnippet }) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [start, end] of snippet.marks) {
    if (start < at) continue;
    parts.push(snippet.text.slice(at, start), <mark key={start} className="rounded-sm bg-accent-sand/30 px-0.5 text-foreground">{snippet.text.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(snippet.text.slice(at));
  return <>{parts}</>;
}

/** The kit's search field (an InputGroup with the search icon), for the saved verses and the Bible search. */
export function VerseSearch({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  return <InputGroup className="min-h-11 rounded-full bg-card shadow-soft">
    <InputGroupAddon>
      <Search />
    </InputGroupAddon>
    <InputGroupInput
      type="search"
      className="min-h-11"
      autoFocus={autoFocus}
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </InputGroup>;
}

/** The kit's "Nothing matches" state. */
export function VerseListEmpty({ title, description }: { title: string; description?: string }) {
  return <Empty className="border border-dashed py-8">
    <EmptyHeader>
      <EmptyTitle>{title}</EmptyTitle>
      {description && <EmptyDescription>{description}</EmptyDescription>}
    </EmptyHeader>
  </Empty>;
}

/**
 * Verse rows (list-block28's divided rows: a title, then a muted line with a calendar date and outline badges), each row a link to the verse in the
 * reader with the whole row as the tap target. Used by Saved verses and the Bible search.
 */
export function VerseList({ label, items, flat = false }: { label: string; items: readonly VerseListItem[]; /** Phones: rows on the page, separated by hairlines, as the personal tools draw them. */ flat?: boolean }) {
  return <ul aria-label={label} className={cn("divide-y overflow-hidden rounded-xl border bg-card shadow-soft", flat && "max-lg:divide-[var(--hv-row-line,var(--border))] max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none")} data-verse-list="">
    {items.map((item) => (
      <li key={item.id} className={cn("relative flex items-start gap-3 px-4 py-3 hover:bg-accent/40", flat && "max-lg:px-0")} data-verse-row="">
        {item.icon && <span aria-hidden="true" className={cn("mt-0.5 shrink-0 text-muted-foreground [&_svg]:size-[18px]", item.tile && "max-lg:hidden")}>{item.icon}</span>}
        {item.tile && <span aria-hidden="true" className="relative shrink-0 lg:hidden"><AppTile app={item.tile} />{item.tile.dot && <span className={cn("absolute -end-0.5 -bottom-0.5 size-2.5 rounded-full border border-background", item.tile.dot)} />}</span>}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link href={item.href} prefetch={false}
            className={cn(
              "leading-snug font-medium outline-none",
              "after:absolute after:inset-0 after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50",
            )}
          >
            {item.title}
          </Link>
          {(item.snippet || item.text) && <p className="line-clamp-2 text-sm text-muted-foreground">{item.snippet ? <MarkedText snippet={item.snippet} /> : item.text}</p>}
          {(item.date || item.badges?.length) && <div className="flex flex-wrap items-center gap-1.5">
            {item.date && <span
              className="text-muted-foreground mr-1 inline-flex items-center gap-1 text-xs"
            >
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {item.date}
            </span>}
            {item.badges?.map((badge) => (
              <Badge key={badge} variant="outline">
                {badge}
              </Badge>
            ))}
          </div>}
        </div>
      </li>
    ))}
  </ul>;
}
