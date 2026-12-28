/** Harvest-owned composition, no kit code of its own: the search field and the result rows are list-block28's (verse-list.tsx, approved 2026-12-12) and the empty state is EmptyState (empty-state15). Bible reader, founder approval 12 Dec 2026. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Search } from "lucide-react";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useBibleClient } from "@/lib/bible/client";
import { BibleLoadError } from "./load-error";
import { formatReference, parseChapterKey, parseReference, readerHref, DEFAULT_CHAPTER } from "@/lib/bible/reference";
import { goUp } from "@/lib/go-up";
import type { BibleSearchHit } from "@/lib/bible/types";
import { VerseList, VerseListEmpty, VerseSearch } from "./verse-list";

/**
 * Bible search (founder, 12 Dec 2026): a word search in the version being read, results as the reference and a snippet with the words marked, each
 * opening the verse in the reader. A typed reference ("John 3:16") also offers to open it. The query stays in the address.
 */
export function BibleSearch() {
  const t = useTranslations("Bible"), client = useBibleClient(), router = useRouter(), params = useSearchParams();
  const version = params.get("v") ?? "KJV";
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [result, setResult] = useState<{ query: string; hits: BibleSearchHit[]; total: number; next: string | null } | null>(null);
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const typed = useMemo(() => /\d/.test(query) ? parseReference(query) : null, [query]);

  useEffect(() => {
    const value = query.trim();
    const timer = window.setTimeout(async () => {
      const next = new URLSearchParams({ v: version, ...(value ? { q: value } : {}) });
      router.replace(`/bible/search?${next}`, { scroll: false });
      setFailed(false);
      if (!value) { setResult(null); return; }
      try {
        const page = await client.search(version, value);
        setResult({ query: value, hits: [...page.hits], total: page.total, next: page.nextCursor });
      } catch { setResult(null); setFailed(true); }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, version, client, router, attempt]);

  async function more() {
    if (!result?.next) return;
    const page = await client.search(version, result.query, { cursor: result.next }).catch(() => null);
    if (!page) { setFailed(true); return; }
    setFailed(false);
    setResult({ ...result, hits: [...result.hits, ...page.hits], next: page.nextCursor });
  }

  return <div className="mx-auto w-full max-w-2xl space-y-4" data-bible-search="">
    <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden"><PhoneDetailHeader title={t("searchTitle", { version })} backLabel={t("back")} onBack={() => goUp(router, readerHref(version, parseChapterKey(params.get("ref")) ?? DEFAULT_CHAPTER))} /></div>
    <h1 className="max-lg:sr-only text-page-title font-semibold tracking-tight">{t("searchTitle", { version })}</h1>
    <VerseSearch label={t("searchPlaceholder")} value={query} onChange={setQuery} autoFocus />
    {typed && <Button type="button" variant="outline" className="min-h-11 w-full justify-start gap-2 rounded-full bg-card shadow-soft" onClick={() => router.push(readerHref(version, typed, typed.verse))} data-go-reference="">
      <ArrowRight aria-hidden="true" />{t("goTo", { reference: formatReference(typed) })}</Button>}
    <div role="status" aria-live="polite" className="text-sm text-muted-foreground">{result ? t("results", { count: result.total }) : ""}</div>
    {failed && <BibleLoadError onRetry={() => { if (result) void more(); else setAttempt((value) => value + 1); }} />}
    {!query.trim() ? <EmptyState icon={Search} size="compact" title={t("searchEmpty")} />
      : result && result.query === query.trim() && !result.hits.length ? <VerseListEmpty title={t("noResults")} description={t("noResultsHint")} />
      : result ? <VerseList label={t("results", { count: result.total })} items={result.hits.map((hit) => ({
        id: `${hit.reference.book}.${hit.reference.chapter}.${hit.reference.verse}`, href: readerHref(version, hit.reference, hit.reference.verse),
        title: formatReference(hit.reference), snippet: hit.snippet,
      }))} /> : null}
    {result?.next && <Button type="button" variant="outline" className="min-h-11 w-full" onClick={more}>{t("loadMore")}</Button>}
  </div>;
}
