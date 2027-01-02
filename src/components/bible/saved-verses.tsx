/** Harvest-owned composition, no kit code of its own: the search field and rows are list-block28's (verse-list.tsx, approved 2026-12-12), the filter chips ChipRow (product-list5) and the empty state EmptyState (empty-state15). Bible reader, founder approval 12 Dec 2026. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Bookmark, Highlighter, NotebookPen } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { ToolScreen } from "@/components/personal/tool-screen";
import { useBibleClient } from "@/lib/bible/client";
import { formatReference, readerHref } from "@/lib/bible/reference";
import { highlightSwatch } from "@/lib/bible/theme";
import { savedVerseTiles } from "@/lib/saved-verses";
import type { BibleSavedItem, BibleSavedKind, BibleVerse } from "@/lib/bible/types";
import { cn } from "@/lib/utils";
import { ReaderPills } from "./reader-toolbar";
import { BibleLoadError } from "./load-error";
import { VerseList, VerseListEmpty, VerseSearch } from "./verse-list";

const kinds = ["bookmark", "highlight", "reflection"] as const satisfies readonly BibleSavedKind[];
const tiles = { bookmark: savedVerseTiles.bookmark, highlight: savedVerseTiles.highlight, reflection: savedVerseTiles.note } as const;
const textOf = (verses: readonly BibleVerse[]) => verses.map((verse) => verse.segments.map((segment) => segment.text).join("")).join(" ");

/**
 * Saved verses (Bible > Bookmarks; founder, 12 Dec 2026): search, the All, Bookmarks, Highlights and Reflections chips, and the saved verses newest
 * first. A row opens the verse in the reader; a reflection shows its own words, the others the verse.
 */
export function SavedVerses() {
  const t = useTranslations("Bible"), format = useFormatter(), client = useBibleClient();
  const [filter, setFilter] = useState<BibleSavedKind | "all">("all"), [query, setQuery] = useState("");
  const [items, setItems] = useState<{ item: BibleSavedItem; text: string }[] | null>(null), [any, setAny] = useState(false);
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(async () => {
      // With nothing chosen or typed, what is shown is everything: one read serves both.
      const narrowed = client.personal.listSaved({ kinds: filter === "all" ? undefined : [filter], query });
      const lists = await Promise.all([narrowed, filter === "all" && !query ? narrowed : client.personal.listSaved()]).catch(() => null);
      if (!lists) { if (live) setFailed(true); return; }
      const [found, all] = lists;
      const withText = await Promise.all(found.map(async (item) => ({ item, text: item.kind === "reflection" ? item.text : textOf(await client.getVerses(item.version, item.range).catch(() => [])) })));
      if (live) { setFailed(false); setItems(withText); setAny(all.length > 0); }
    }, 150);
    return () => { live = false; window.clearTimeout(timer); };
  }, [client, filter, query, attempt]);
  const icon = (item: BibleSavedItem) => item.kind === "bookmark" ? <Bookmark /> : item.kind === "reflection" ? <NotebookPen />
    : <span className="relative inline-flex"><Highlighter /><span className={cn("absolute -end-0.5 -bottom-0.5 size-2 rounded-full", highlightSwatch[item.color])} /></span>;

  const chips = [{ id: "all", label: t("all"), active: filter === "all", onSelect: () => setFilter("all") },
    ...kinds.map((kind) => ({ id: kind, label: t(`kinds.${kind}`), active: filter === kind, onSelect: () => setFilter(kind) }))];
  // Phones: the personal tools' header band with the search; the page's name is the title row above it.
  return <ToolScreen search={{ value: query, onChange: setQuery, label: t("searchSaved"), placeholder: t("searchSaved") }} moreTitle={t("savedVerses")} data-saved-verses="">
    <ReaderPills signedIn page="bookmarks" />
    <div className="space-y-1 max-lg:sr-only">
      <h1 className="text-page-title font-semibold tracking-tight">{t("savedVerses")}</h1>
      {items && <p className="text-sm text-muted-foreground" data-saved-count="">{t("savedCount", { count: items.length })}</p>}
    </div>
    {failed ? <BibleLoadError onRetry={() => { setFailed(false); setAttempt((value) => value + 1); }} />
      : items && !any ? <EmptyState illustration="emptySaved" icon={Bookmark} headingLevel={2} title={t("savedEmpty")}
      action={<Button asChild className="min-h-11"><Link href="/bible" prefetch={false}>{t("openReader")}</Link></Button>} />
      : <>
        <div className="max-lg:hidden"><VerseSearch label={t("searchSaved")} value={query} onChange={setQuery} /></div>
        <ChipRow label={t("filterSaved")} labelHidden chips={chips} />
        {items && (items.length ? <VerseList flat label={t("savedVerses")} items={items.map(({ item, text }) => ({
          tile: item.kind === "highlight" ? { ...tiles.highlight, dot: highlightSwatch[item.color] } : tiles[item.kind], id: item.id, href: readerHref(item.version, item.range, item.range.verse), icon: icon(item), title: formatReference(item.range), text,
          date: format.dateTime(new Date(item.kind === "reflection" ? item.updatedAt : item.createdAt), { day: "numeric", month: "short", year: "numeric" }),
          badges: [item.version, t(`kind.${item.kind}`)],
        }))} /> : <VerseListEmpty title={t("noSavedMatch")} />)}
      </>}
  </ToolScreen>;
}
