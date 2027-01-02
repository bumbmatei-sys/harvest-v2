/** Harvest-owned screen composition (free app Bible reader, founder 12 Dec 2026): the text (chapter-text.tsx), the toolbar (button-group15 round buttons), the chapter pill in the shared phone dock, the Fonts and settings sheet (sheet6) and the verse actions (drawer2). Notes: docs/ui-sources.md. */
"use client";
import { useFailure, worked } from "@/hooks/use-failure";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, ChevronLeft, ChevronRight, NotebookPen, Pencil } from "lucide-react";
import { useBibleClient } from "@/lib/bible/client";
import { readingFontFamily, readingFontVariables } from "@/lib/bible/fonts";
import { adjacentChapter, chapterKey, DEFAULT_CHAPTER, formatReference, parseChapterKey, readerHref, sameChapter } from "@/lib/bible/reference";
import { LINE_HEIGHT } from "@/lib/bible/settings";
import { READING_VAR_NAMES, readingThemeVars } from "@/lib/bible/theme";
import type { BibleChapter, BibleSavedItem, ChapterRef, ReadingSettings } from "@/lib/bible/types";
import { FreePhoneDock, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { useScrollChrome } from "@/components/phone-nav/phone-nav";
import { resetScrollChrome } from "@/components/phone-nav/scroll-chrome";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ChapterText } from "./chapter-text";
import { BibleLoadError } from "./load-error";
import { placeAt, savePlace, type ReadingPlace } from "@/lib/bible/reading-place";
import { clearTraversal, justTraversed, markTraversal } from "@/lib/traversal";
import { onPage, ReaderToolbar } from "./reader-toolbar";
import { ReaderSettingsSheet } from "./reader-settings";
import { VerseActions } from "./verse-actions";

type Loaded = { ref: ChapterRef; chapter: BibleChapter | null; saved: readonly BibleSavedItem[] };

/** Sets the reading theme's colour variables on the page root while the reader is open (the frame reads them for its background). */
export function useReadingTheme(settings: ReadingSettings | null) {
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement, vars = readingThemeVars(settings.theme);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    root.dataset.readingTheme = settings.theme;
    return () => { for (const name of READING_VAR_NAMES) root.style.removeProperty(name); delete root.dataset.readingTheme; };
  }, [settings]);
}

// Back and Forward are noticed from the first visit to the reader on, so a reader that mounts again knows it was returned to.
if (typeof window !== "undefined") window.addEventListener("popstate", markTraversal);
const address = () => window.location.pathname + window.location.search;
/** The tab's storage, or nothing where the browser blocks it (reading it then throws). */
const tabStorage = () => { try { return window.sessionStorage; } catch { return null; } };

/**
 * The free app's Bible reader (phones first; desktop is the same column, centred). The address holds the version, chapter and an optional verse
 * (`/bible?v=KJV&ref=JHN.1&verse=5`); without them the reader opens the last position, else John 1. With continuous scrolling the next chapter
 * is added when the end comes into view; otherwise the arrows or a sideways swipe change chapter.
 */
export function BibleReader({ phone, shareBase }: { phone: FreePhoneProps; /** The app's public address for shared verse links. */ shareBase: string }) {
  const t = useTranslations("Bible"), client = useBibleClient(), router = useRouter(), params = useSearchParams(), failure = useFailure();
  const [settings, setSettings] = useState<ReadingSettings | null>(null);
  const [start, setStart] = useState<{ version: string; ref: ChapterRef } | null>(null);
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [current, setCurrent] = useState<ChapterRef | null>(null);
  const [selected, setSelected] = useState<{ ref: ChapterRef; verse: number } | null>(null);
  // The phone's two buttons under each chapter act on the verse last tapped in that chapter; with none yet, they ask for one.
  const [lastVerse, setLastVerse] = useState<{ ref: ChapterRef; verse: number } | null>(null), [intent, setIntent] = useState<{ kind: "highlight" | "note"; ref: ChapterRef } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ended, setEnded] = useState(false), [failed, setFailed] = useState(false);
  const end = useRef<HTMLDivElement>(null), loading = useRef(false), touch = useRef<{ x: number; y: number } | null>(null);
  const verseParam = Number(params.get("verse")) || null;
  const shownVerse = useRef<string | null>(null), returnTo = useRef<ReadingPlace | null>(null);

  // Settings and the starting chapter: the address first, then the last position, then John 1.
  useEffect(() => {
    let live = true;
    void (async () => {
      const [saved, last] = await Promise.all([client.personal.getSettings(), client.personal.getLastPosition()]);
      if (!live) return;
      const fromAddress = parseChapterKey(params.get("ref")), version = params.get("v") ?? last?.version ?? saved.version;
      const next = version !== saved.version ? await client.personal.saveSettings({ version }).catch(() => ({ ...saved, version })) : saved;
      if (!live) return;
      setSettings(next);
      // Back or Forward: start at the chapter the person was reading here, which may be one that loaded below the first.
      const tab = justTraversed() ? tabStorage() : null;
      returnTo.current = tab ? placeAt(tab, address()) : null;
      setStart({ version: next.version, ref: parseChapterKey(returnTo.current?.chapter ?? null) ?? fromAddress ?? (last ? { book: last.book, chapter: last.chapter } : DEFAULT_CHAPTER) });
    })();
    return () => { live = false; };
  }, [client, params]);
  useReadingTheme(settings);
  // Immersive reading through the shared phone scroll chrome (scroll-chrome.ts): scrolling down slides the top row (data-scroll-chrome="top") and the
  // tab bar away and moves the chapter bar (data-scroll-chrome="bottom") down into the tab bar's place; up brings them back. Opening a sheet shows them.
  const { hidden: immersive } = useScrollChrome();
  useEffect(() => { if (settingsOpen || selected) resetScrollChrome(); }, [settingsOpen, selected]);

  const version = start?.version ?? settings?.version ?? "KJV";
  const load = useCallback(async (ref: ChapterRef): Promise<Loaded> => {
    const [chapter, saved] = await Promise.all([client.getChapter(version, ref), client.personal.listForChapter(version, ref).catch(() => [])]);
    return { ref, chapter, saved };
  }, [client, version]);

  useEffect(() => {
    if (!start) return;
    let live = true;
    void load(start.ref).then((first) => {
      if (!live) return;
      setFailed(false); setLoaded([first]); setCurrent(start.ref); setEnded(false); setSelected(null); setLastVerse(null); setIntent(null);
      void client.personal.saveLastPosition({ version: start.version, ...start.ref, ...(verseParam ? { verse: verseParam } : {}) });
    }, () => { if (live) { setFailed(true); setLoaded([]); setCurrent(start.ref); } });
    return () => { live = false; };
  }, [start, load, client, verseParam]);

  // A verse in the address scrolls into view and flashes, once: a chapter loading below must not throw the reader back to it.
  useEffect(() => {
    if (!verseParam) { shownVerse.current = null; return; }
    if (!loaded.length || !start) return;
    const id = `v-${start.ref.book}-${start.ref.chapter}-${verseParam}`, element = document.getElementById(id);
    if (!element || shownVerse.current === id) return;
    shownVerse.current = id;
    if (returnTo.current) return;
    element.scrollIntoView({ block: "center" });
    element.dataset.flash = "true";
    window.setTimeout(() => { delete element.dataset.flash; }, 1600);
  }, [verseParam, loaded.length, start]);

  // Back puts the person where they were in the chapter. A place further down than the text so far waits for the next chapter to load.
  useEffect(() => {
    const place = returnTo.current;
    if (!place || !loaded.length) return;
    const stop = () => { returnTo.current = null; };
    const timer = window.setTimeout(() => {
      const section = document.querySelector(`[data-chapter="${place.chapter}"]`);
      if (!section) return;
      const top = window.scrollY + section.getBoundingClientRect().top + place.offset;
      // The page's own jump, not a person scrolling: the bars stay.
      resetScrollChrome();
      window.scrollTo(0, top);
      if (document.documentElement.scrollHeight - window.innerHeight >= top) stop();
    }, 50);
    const inputs = ["touchstart", "wheel", "keydown"] as const;
    for (const type of inputs) window.addEventListener(type, stop, { passive: true });
    return () => { window.clearTimeout(timer); for (const type of inputs) window.removeEventListener(type, stop); };
  }, [loaded]);
  // The place is noted as the person reads: the chapter at the top and how far into it.
  useEffect(() => {
    if (!loaded.length) return;
    // Only under the address this text was shown for: on the way to the next page the old text is still there, under the new address.
    const at = address();
    const note = () => {
      if (address() !== at || returnTo.current) return;
      const sections = [...document.querySelectorAll<HTMLElement>("[data-chapter]")];
      const top = sections.filter((section) => section.getBoundingClientRect().top <= 96).at(-1) ?? sections[0];
      const tab = tabStorage();
      if (tab && top?.dataset.chapter) savePlace(tab, at, { chapter: top.dataset.chapter, offset: Math.round(-top.getBoundingClientRect().top) });
    };
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, [loaded]);

  // Continuous scrolling: add the next chapter when the end of the text comes into view.
  const continuous = settings?.continuousScroll ?? true, last = loaded[loaded.length - 1];
  useEffect(() => {
    const target = end.current;
    if (!continuous || !target || !last?.chapter?.next || ended) return;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || loading.current || !last.chapter?.next) return;
      loading.current = true;
      // A failed read leaves the text as it is; reaching the end again asks once more.
      const next = await load(last.chapter.next).catch(() => null);
      loading.current = false;
      if (!next) return;
      if (next.chapter) setLoaded((items) => items.some((item) => sameChapter(item.ref, next.ref)) ? items : [...items, next]);
      else setEnded(true);
    }, { rootMargin: "0px 0px 600px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [continuous, last, load, ended]);

  // The chapter pill (and so the saved place) is the chapter at the top of the text. It changes only when the person scrolls: a short chapter stays
  // the one being read while the next is already loaded below it.
  useEffect(() => {
    if (loaded.length < 2) return;
    const follow = () => {
      const sections = [...document.querySelectorAll<HTMLElement>("[data-chapter]")];
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      // Just under the top row.
      const top = atEnd ? sections.at(-1) : sections.filter((section) => section.getBoundingClientRect().top <= 96).at(-1) ?? sections[0];
      const ref = parseChapterKey(top?.dataset.chapter);
      if (ref) setCurrent(ref);
    };
    window.addEventListener("scroll", follow, { passive: true });
    return () => window.removeEventListener("scroll", follow);
  }, [loaded]);
  useEffect(() => {
    if (current && start && !sameChapter(current, start.ref)) void client.personal.saveLastPosition({ version: start.version, ...current });
  }, [current, start, client]);

  const shown = current ?? start?.ref ?? null;
  const shownChapter = loaded.find((item) => shown && sameChapter(item.ref, shown))?.chapter ?? null;
  // A chapter the version does not hold still has a previous and next chapter.
  const previous = shownChapter ? shownChapter.previous : shown ? adjacentChapter(shown, -1) : null;
  const nextRef = shownChapter ? shownChapter.next : shown ? adjacentChapter(shown, 1) : null;
  const go = useCallback((ref: ChapterRef | null) => { if (ref) { clearTraversal(); router.push(readerHref(version, ref)); } }, [router, version]);
  const refresh = useCallback(async (ref: ChapterRef) => {
    const saved = await client.personal.listForChapter(version, ref).catch(() => null);
    if (!saved) return;
    setLoaded((items) => items.map((item) => sameChapter(item.ref, ref) ? { ...item, saved } : item));
  }, [client, version]);

  const updateSettings = useCallback(async function update(change: Partial<ReadingSettings>) {
    setSettings((value) => value ? { ...value, ...change } : value);
    const of = Object.keys(change).join("-");
    try { setSettings(await client.personal.saveSettings(change)); worked("reading", of); } catch { failure("reading", () => void update(change), of); }
  }, [client, failure]);

  const style = useMemo(() => settings ? { fontFamily: readingFontFamily[settings.font], fontSize: `${settings.fontSize}px`, lineHeight: LINE_HEIGHT[settings.lineSpacing] } : undefined, [settings]);
  const here = shown ? readerHref(version, shown) : "/bible";
  const pick = (ref: ChapterRef) => `/bible/books?${new URLSearchParams({ v: version, ref: chapterKey(ref) })}`;
  const label = shown ? formatReference(shown) : "";
  const swipe = {
    onTouchStart: (event: React.TouchEvent) => { touch.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; },
    onTouchEnd: (event: React.TouchEvent) => {
      const from = touch.current; touch.current = null;
      if (!from) return;
      const dx = event.changedTouches[0].clientX - from.x, dy = event.changedTouches[0].clientY - from.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? nextRef : previous);
    },
  };
  const arrow = (step: "previous" | "next", className?: string) => {
    const target = step === "previous" ? previous : nextRef, Icon = step === "previous" ? ChevronLeft : ChevronRight;
    return <PhoneRoundButton label={t(step === "previous" ? "previousChapter" : "nextChapter")} className={className} disabled={!target} onClick={() => go(target)} data-reader-step={step}>
      <Icon aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>;
  };
  const pill = (className: string) => <Button asChild variant="outline" className={cn("h-11 min-w-0 flex-1 rounded-full text-[15px] font-semibold", className)}>
    <Link href={shown ? pick(shown) : "/bible/books"} prefetch={false} aria-label={t("chooseChapter", { reference: label })} data-reader-chapter="">
      <span className="truncate">{label}</span></Link>
  </Button>;
  // At the end of every chapter, so they are reached before the next one; each names the whole verse, as the chapters run on.
  const verseButtons = (ref: ChapterRef) => {
    const tapped = lastVerse && sameChapter(lastVerse.ref, ref) ? lastVerse : null;
    return <div className="flex flex-col gap-2.5 pt-1 pb-8 font-sans text-sm leading-normal lg:hidden" data-reader-verse-buttons={chapterKey(ref)}>
      {(["highlight", "note"] as const).map((kind) => <Button key={kind} type="button" variant="secondary" className="h-12 w-full gap-2 rounded-[13px] text-sm font-semibold"
        onClick={() => { setIntent({ kind, ref }); if (tapped) setSelected(tapped); }}>
        {kind === "highlight" ? <><Pencil aria-hidden="true" />{tapped ? t("highlightVerse", { reference: formatReference({ ...tapped.ref, verse: tapped.verse }) }) : t("highlightAVerse")}</> : <><NotebookPen aria-hidden="true" />{t("addNote")}</>}
      </Button>)}
      {intent && !tapped && sameChapter(intent.ref, ref) && <p role="status" className="text-center text-sm">{t("tapVerse")}</p>}
    </div>;
  };
  const selectedChapter = selected ? loaded.find((item) => sameChapter(item.ref, selected.ref)) : undefined;
  const selectedVerse = selectedChapter?.chapter?.verses.find((verse) => verse.number === selected?.verse) ?? null;

  // The reader's chapter bar takes the dock's pill row place (the Read, Plans and Saved pills are in the top row), so the dock draws only the tab
  // bar here; the content keeps the pill row's space for the chapter bar.
  return <div className={cn(readingFontVariables, "text-[var(--reading-fg,var(--foreground))] [&_[data-phone-dock]>*:not([data-phone-tabs-slot])]:hidden")} data-bible-reader="" data-reading-font={settings?.font}>
    {/* Phones: the top row is fixed at the top and slides away when scrolling down (immersive reading); desktop keeps it in the column. */}
    <div data-reader-top="" data-scroll-chrome="top" inert={immersive || undefined}
      className="phone-header-curve fixed inset-x-0 top-0 z-30 bg-[var(--reading-bg,var(--background))] [--phone-header-bg:color-mix(in_srgb,var(--reading-fg,var(--foreground))_6%,var(--reading-bg,var(--background)))] lg:static lg:bg-transparent pt-[env(safe-area-inset-top)] pr-[calc(1rem+env(safe-area-inset-right))] pl-[calc(1rem+env(safe-area-inset-left))] lg:p-0">
      <ReaderToolbar version={version} signedIn={phone.signedIn} onSettings={() => setSettingsOpen(true)}
        searchHref={`/bible/search?v=${encodeURIComponent(version)}`} versionsHref={`/bible/versions?${new URLSearchParams({ v: version, ...(shown ? { ref: chapterKey(shown) } : {}) })}`} />
    </div>
    <div aria-hidden="true" data-reader-spacer="" className="h-16 lg:hidden" />
    <h1 className="sr-only">{label || t("title")}</h1>
    <article className="mx-auto max-w-[40rem] pb-6 break-words" style={style} {...swipe} data-reader-text="">
      {failed ? <BibleLoadError onRetry={() => { setFailed(false); setStart((value) => value && { ...value }); }} />
        : !loaded.length ? <div className="space-y-4" role="status" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2, 3, 4].map((line) => <Skeleton key={line} className="h-5 w-full" />)}</div>
        : loaded.map((item) => item.chapter
          ? <Fragment key={chapterKey(item.ref)}>
            <ChapterText chapter={item.chapter} saved={item.saved} title={formatReference(item.ref)}
              selected={selected && sameChapter(selected.ref, item.ref) ? selected.verse : null} onVerse={(verse) => { setSelected({ ref: item.ref, verse }); setLastVerse({ ref: item.ref, verse }); }} />
            {verseButtons(item.ref)}
          </Fragment>
          : <div key={chapterKey(item.ref)} className="font-sans text-sm" data-reader-unavailable="">
            <EmptyState icon={BookOpen} headingLevel={2} title={t("unavailable", { reference: formatReference(item.ref), version })}
              action={<Button asChild variant="outline" className="min-h-11"><Link href={pick(item.ref)} prefetch={false}>{t("chooseAnother")}</Link></Button>} />
          </div>)}
      <div ref={end} aria-hidden="true" />
    </article>
    {/* Desktop: the same chapter pill and arrows under the text. */}
    <div className="mx-auto hidden max-w-[40rem] items-center gap-2 pb-10 font-sans lg:flex" data-reader-bar="desktop">
      {arrow("previous", onPage)}{pill("border-[var(--reading-border,var(--border))] bg-[var(--reading-surface,var(--card))] text-[var(--reading-fg,var(--foreground))] hover:bg-[var(--reading-border,var(--accent))] hover:text-[var(--reading-fg,var(--foreground))]")}{arrow("next", onPage)}
    </div>
    <div className="font-sans text-foreground">
      {/* Phones: the chapter bar sits where the dock's pill row would, above the tab bar, and moves down into its place while reading. */}
      <div data-reader-bar="phone" data-scroll-chrome="bottom"
        className="fixed inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom)+var(--phone-tabs-space))] z-40 flex items-center gap-2 pr-[calc(0.875rem+env(safe-area-inset-right))] pl-[calc(0.875rem+env(safe-area-inset-left))] lg:hidden">
        {arrow("previous")}{pill("bg-card shadow-soft dark:bg-card")}{arrow("next")}
      </div>
      <FreePhoneDock {...phone} returnTo={here} />
    </div>
    {settings && <ReaderSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={updateSettings} />}
    {selected && selectedVerse && <VerseActions open startWriting={intent?.kind === "note"} onOpenChange={(open) => { if (!open) { setSelected(null); setIntent(null); } }} version={version} chapterRef={selected.ref}
      verse={selectedVerse} saved={selectedChapter?.saved ?? []} signedIn={phone.signedIn} shareBase={shareBase} onSaved={() => refresh(selected.ref)} />}
  </div>;
}
