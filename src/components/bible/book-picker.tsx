/** Derived from Shadcn UI Kit item command1 (free), registry retrieved 2026-12-12, approved 2026-12-12 (Bible reader, approved 12 Dec with founder changes). Local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, BookOpen } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { useBibleClient } from "@/lib/bible/client";
import { BibleListLoading, BibleLoadError } from "./load-error";
import { DEFAULT_CHAPTER, formatReference, parseChapterKey, parseReference, readerHref } from "@/lib/bible/reference";
import { goUp } from "@/lib/go-up";
import { useBackLayer } from "@/hooks/use-back-layer";
import { clearTraversal } from "@/lib/traversal";
import type { BibleBook } from "@/lib/bible/types";
import { cn } from "@/lib/utils";

/** The kit's command list, sized for a phone list: 44px rows and a 44px search field. */
/** Plain substring matching (the kit default is fuzzy, which lists Ephesians for "psa"). */
export const containsFilter = (value: string, search: string) => value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0;
export const commandList = "bg-transparent **:data-[slot=command-input-wrapper]:h-12 **:data-[slot=command-input-wrapper]:rounded-full **:data-[slot=command-input-wrapper]:border **:data-[slot=command-input-wrapper]:bg-card **:data-[slot=command-input-wrapper]:shadow-soft **:data-[slot=command-input-wrapper]:px-4 [&_[cmdk-group-heading]]:px-1 [&_[cmdk-group-heading]]:pt-4 [&_[cmdk-group-heading]]:text-xs";

/**
 * Book and chapter (founder, 12 Dec 2026): full screen, the books in canonical order (the kit's command list with a search field; a typed reference
 * such as "John 3:16" opens it directly), then the chapters of the chosen book as a grid. Picking a chapter opens it in the reader.
 */
export function BookPicker({ onPick }: { /** Picking for a form (inside the form's own sheet, so no header here): the chosen chapter comes back instead of opening the reader. */ onPick?: (passage: { book: string; chapter: number; verse?: number; endVerse?: number }) => void } = {}) {
  const t = useTranslations("Bible"), client = useBibleClient(), router = useRouter(), params = useSearchParams();
  const version = params.get("v") ?? "KJV", current = parseChapterKey(params.get("ref"));
  const [books, setBooks] = useState<readonly BibleBook[] | null>(null);
  const [book, setBook] = useState<string | null>(params.get("book"));
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void client.listBooks(version).then((items) => { if (live) { setFailed(false); setBooks(items); } }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [client, version, attempt]);
  const chosen = books?.find((item) => item.code === book) ?? null;
  // Picking inside a sheet, the phone's Back goes from the chapters to the books, not out of the sheet.
  useBackLayer({ open: Boolean(onPick && book), onOpenChange: (open) => { if (!open) setBook(null); } });
  const typed = useMemo(() => /\d/.test(query) ? parseReference(query) : null, [query]);
  const back = () => chosen ? setBook(null) : goUp(router, readerHref(version, current ?? DEFAULT_CHAPTER));
  const groups = [{ id: "old", label: t("oldTestament") }, { id: "new", label: t("newTestament") }] as const;

  return <div className="mx-auto w-full max-w-2xl" data-book-picker="">
    {!onPick && <>
      <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden"><PhoneDetailHeader title={chosen ? chosen.name : t("books")} backLabel={t("back")} onBack={back} /></div>
      <h1 className="max-lg:sr-only mb-6 text-page-title font-semibold tracking-tight">{chosen ? chosen.name : t("books")}</h1>
    </>}
    {failed ? <BibleLoadError onRetry={() => { setFailed(false); setAttempt((value) => value + 1); }} /> : !books ? <BibleListLoading /> : chosen ? <>
      <h2 className={onPick ? "text-sm font-medium" : "sr-only"}>{onPick ? chosen.name : t("chapters")}</h2>
      <ul className="grid grid-cols-5 gap-2 pt-2 sm:grid-cols-8" aria-label={t("chaptersOf", { book: chosen.name })} data-chapter-grid="">
        {Array.from({ length: chosen.chapters }, (_, index) => index + 1).map((chapter) => {
          const here = current?.book === chosen.code && current.chapter === chapter;
          const look = cn("aspect-square h-auto min-h-11 w-full rounded-xl text-base shadow-soft", here && "border-foreground/30 bg-foreground/10");
          if (onPick) return <li key={chapter}><Button type="button" variant="outline" className={look} aria-label={formatReference({ book: chosen.code, chapter })} onClick={() => onPick({ book: chosen.code, chapter })}>{chapter}</Button></li>;
          return <li key={chapter}><Button asChild variant="outline" className={look}>
            <Link href={readerHref(version, { book: chosen.code, chapter })} prefetch={false} aria-current={here ? "page" : undefined} onClick={clearTraversal} aria-label={formatReference({ book: chosen.code, chapter })}>{chapter}</Link>
          </Button></li>;
        })}
      </ul>
      <Button type="button" variant="ghost" className={cn("mt-4 min-h-11", !onPick && "max-lg:hidden")} onClick={() => setBook(null)}>{t("allBooks")}</Button>
    </> : <Command className={commandList} filter={containsFilter} loop>
      <CommandInput className="h-11" placeholder={t("searchBooks")} aria-label={t("searchBooks")} value={query} onValueChange={setQuery} />
      <CommandList className="max-h-none pb-6">
        <CommandEmpty>{t("noBooks")}</CommandEmpty>
        {typed && <CommandGroup forceMount>
          <CommandItem forceMount value={`go ${query}`} className="min-h-11 gap-3" onSelect={() => { if (onPick) onPick(typed); else { clearTraversal(); router.push(readerHref(version, typed, typed.verse)); } }} data-go-reference="">
            <ArrowRight aria-hidden="true" />
            <span>{t("goTo", { reference: formatReference(typed) })}</span>
          </CommandItem>
        </CommandGroup>}
        {groups.map((group) => <CommandGroup key={group.id} heading={group.label}>
          {(books ?? []).filter((item) => item.testament === group.id).map((item) => <CommandItem key={item.code} value={`${item.name} ${item.code}`} className="min-h-11 gap-3" onSelect={() => setBook(item.code)} data-book={item.code}>
            <BookOpen aria-hidden="true" />
            <span>{item.name}</span>
            <span className="ms-auto text-xs text-muted-foreground">{item.chapters}</span>
          </CommandItem>)}
        </CommandGroup>)}
      </CommandList>
    </Command>}
  </div>;
}
