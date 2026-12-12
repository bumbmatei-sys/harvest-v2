/** Harvest-owned screen composition (free app Bible reader, founder 12 Dec 2026): the text (chapter-text.tsx), the toolbar (button-group15 round buttons), the chapter pill in the shared phone dock, the Fonts and settings sheet (sheet6) and the verse actions (drawer2). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, ChevronLeft, ChevronRight } from "lucide-react";
import { useBibleClient } from "@/lib/bible/client";
import { readingFontFamily, readingFontVariables } from "@/lib/bible/fonts";
import { adjacentChapter, chapterKey, DEFAULT_CHAPTER, formatReference, parseChapterKey, readerHref, sameChapter } from "@/lib/bible/reference";
import { LINE_HEIGHT } from "@/lib/bible/settings";
import { READING_VAR_NAMES, readingThemeVars } from "@/lib/bible/theme";
import { useImmersiveReading } from "@/lib/bible/use-immersive";
import type { BibleChapter, BibleSavedItem, ChapterRef, ReadingSettings } from "@/lib/bible/types";
import { FreePhoneDock, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ChapterText } from "./chapter-text";
import { onPage, ReaderToolbar } from "./reader-toolbar";
import { ReaderSettingsSheet } from "./reader-settings";
import { VerseActions } from "./verse-actions";

type Loaded = { ref: ChapterRef; chapter: BibleChapter | null; saved: readonly BibleSavedItem[] };

/** Sets the reading theme's colour variables on the page root while the reader is open (the frame reads them for its background). */
function useReadingTheme(settings: ReadingSettings | null) {
  useEffect(() => {
    if (!settings) return;
    const root = document.documentElement, vars = readingThemeVars(settings.theme);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    root.dataset.readingTheme = settings.theme;
    return () => { for (const name of READING_VAR_NAMES) root.style.removeProperty(name); delete root.dataset.readingTheme; };
  }, [settings]);
}

/**
 * The phone dock while reading immersively: the tab bar slides away and the chapter pill slides down into its place (globals.css,
 * `data-reader-immersive`). This measures how far the pill moves (the tab bar's height and the dock's gap) and takes the hidden tab bar out of the
 * focus order. TODO(hide-nav-on-scroll): the shared phone-shell hook's bottom-controls opt-in replaces this once it merges.
 */
function useImmersiveDock(hidden: boolean) {
  useEffect(() => {
    const dock = document.querySelector<HTMLElement>("[data-phone-dock]"), bar = dock?.lastElementChild as HTMLElement | null | undefined;
    if (!dock || !bar) return;
    const measure = () => dock.style.setProperty("--reader-dock-drop", `${bar.offsetHeight + parseFloat(getComputedStyle(dock).rowGap || "0")}px`);
    measure();
    bar.inert = hidden;
    window.addEventListener("resize", measure);
    return () => { window.removeEventListener("resize", measure); bar.inert = false; };
  }, [hidden]);
}

/**
 * The free app's Bible reader (phones first; desktop is the same column, centred). The address holds the version, chapter and an optional verse
 * (`/bible?v=KJV&ref=JHN.1&verse=5`); without them the reader opens the last position, else John 1. With continuous scrolling the next chapter
 * is added when the end comes into view; otherwise the arrows or a sideways swipe change chapter.
 */
export function BibleReader({ phone, shareBase }: { phone: FreePhoneProps; /** The app's public address for shared verse links. */ shareBase: string }) {
  const t = useTranslations("Bible"), client = useBibleClient(), router = useRouter(), params = useSearchParams();
  const [settings, setSettings] = useState<ReadingSettings | null>(null);
  const [start, setStart] = useState<{ version: string; ref: ChapterRef } | null>(null);
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [current, setCurrent] = useState<ChapterRef | null>(null);
  const [selected, setSelected] = useState<{ ref: ChapterRef; verse: number } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [ended, setEnded] = useState(false);
  const end = useRef<HTMLDivElement>(null), loading = useRef(false), touch = useRef<{ x: number; y: number } | null>(null);
  const verseParam = Number(params.get("verse")) || null;

  // Settings and the starting chapter: the address first, then the last position, then John 1.
  useEffect(() => {
    let live = true;
    void (async () => {
      const [saved, last] = await Promise.all([client.personal.getSettings(), client.personal.getLastPosition()]);
      if (!live) return;
      const fromAddress = parseChapterKey(params.get("ref")), version = params.get("v") ?? last?.version ?? saved.version;
      const next = version !== saved.version ? await client.personal.saveSettings({ version }) : saved;
      if (!live) return;
      setSettings(next);
      setStart({ version: next.version, ref: fromAddress ?? (last ? { book: last.book, chapter: last.chapter } : DEFAULT_CHAPTER) });
    })();
    return () => { live = false; };
  }, [client, params]);
  useReadingTheme(settings);
  const immersive = useImmersiveReading(!settingsOpen && selected === null);
  useImmersiveDock(immersive);

  const version = start?.version ?? settings?.version ?? "KJV";
  const load = useCallback(async (ref: ChapterRef): Promise<Loaded> => {
    const [chapter, saved] = await Promise.all([client.getChapter(version, ref), client.personal.listForChapter(version, ref)]);
    return { ref, chapter, saved };
  }, [client, version]);

  useEffect(() => {
    if (!start) return;
    let live = true;
    void load(start.ref).then((first) => {
      if (!live) return;
      setLoaded([first]); setCurrent(start.ref); setEnded(false); setSelected(null);
      void client.personal.saveLastPosition({ version: start.version, ...start.ref, ...(verseParam ? { verse: verseParam } : {}) });
    });
    return () => { live = false; };
  }, [start, load, client, verseParam]);

  // A verse in the address scrolls into view and flashes once.
  useEffect(() => {
    if (!verseParam || !loaded.length || !start) return;
    const element = document.getElementById(`v-${start.ref.book}-${start.ref.chapter}-${verseParam}`);
    if (!element) return;
    element.scrollIntoView({ block: "center" });
    element.dataset.flash = "true";
    const timer = window.setTimeout(() => { delete element.dataset.flash; }, 1600);
    return () => window.clearTimeout(timer);
  }, [verseParam, loaded.length, start]);

  // Continuous scrolling: add the next chapter when the end of the text comes into view.
  const continuous = settings?.continuousScroll ?? true, last = loaded[loaded.length - 1];
  useEffect(() => {
    const target = end.current;
    if (!continuous || !target || !last?.chapter?.next || ended) return;
    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting || loading.current || !last.chapter?.next) return;
      loading.current = true;
      const next = await load(last.chapter.next);
      loading.current = false;
      if (next.chapter) setLoaded((items) => items.some((item) => sameChapter(item.ref, next.ref)) ? items : [...items, next]);
      else setEnded(true);
    }, { rootMargin: "0px 0px 600px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [continuous, last, load, ended]);

  // The chapter pill follows the chapter being read.
  useEffect(() => {
    if (loaded.length < 2) return;
    const observer = new IntersectionObserver((entries) => {
      const shown = entries.filter((entry) => entry.isIntersecting).map((entry) => parseChapterKey((entry.target as HTMLElement).dataset.chapter));
      const ref = shown[shown.length - 1];
      if (ref) setCurrent(ref);
    }, { rootMargin: "-40% 0px -55% 0px" });
    for (const element of document.querySelectorAll("[data-chapter]")) observer.observe(element);
    return () => observer.disconnect();
  }, [loaded]);
  useEffect(() => {
    if (current && start && !sameChapter(current, start.ref)) void client.personal.saveLastPosition({ version: start.version, ...current });
  }, [current, start, client]);

  const shown = current ?? start?.ref ?? null;
  const shownChapter = loaded.find((item) => shown && sameChapter(item.ref, shown))?.chapter ?? null;
  // A chapter the version does not hold still has a previous and next chapter.
  const previous = shownChapter ? shownChapter.previous : shown ? adjacentChapter(shown, -1) : null;
  const nextRef = shownChapter ? shownChapter.next : shown ? adjacentChapter(shown, 1) : null;
  const go = useCallback((ref: ChapterRef | null) => { if (ref) router.push(readerHref(version, ref)); }, [router, version]);
  const refresh = useCallback(async (ref: ChapterRef) => {
    const saved = await client.personal.listForChapter(version, ref);
    setLoaded((items) => items.map((item) => sameChapter(item.ref, ref) ? { ...item, saved } : item));
  }, [client, version]);

  const updateSettings = useCallback(async (change: Partial<ReadingSettings>) => {
    setSettings((value) => value ? { ...value, ...change } : value);
    setSettings(await client.personal.saveSettings(change));
  }, [client]);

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
  const selectedChapter = selected ? loaded.find((item) => sameChapter(item.ref, selected.ref)) : undefined;
  const selectedVerse = selectedChapter?.chapter?.verses.find((verse) => verse.number === selected?.verse) ?? null;

  return <div className={cn(readingFontVariables, "text-[var(--reading-fg,var(--foreground))]")} data-bible-reader="" data-reading-font={settings?.font}>
    {/* Phones: the top row is fixed at the top and slides away when scrolling down (immersive reading); desktop keeps it in the column. */}
    <div data-reader-top="" data-hidden={immersive ? "true" : undefined} inert={immersive || undefined}
      className="fixed inset-x-0 top-0 z-30 bg-[var(--reading-bg,var(--background))] pt-[env(safe-area-inset-top)] pr-[calc(1rem+env(safe-area-inset-right))] pl-[calc(1rem+env(safe-area-inset-left))] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-[hidden=true]:-translate-y-full data-[hidden=true]:opacity-0 lg:static lg:bg-transparent lg:p-0">
      <ReaderToolbar version={version} signedIn={phone.signedIn} onSettings={() => setSettingsOpen(true)}
        searchHref={`/bible/search?v=${encodeURIComponent(version)}`} versionsHref={`/bible/versions?${new URLSearchParams({ v: version, ...(shown ? { ref: chapterKey(shown) } : {}) })}`} />
    </div>
    <div aria-hidden="true" className="h-16 lg:hidden" />
    <h1 className="sr-only">{label || t("title")}</h1>
    <article className="mx-auto max-w-[40rem] pb-6 break-words" style={style} {...swipe} data-reader-text="">
      {!loaded.length ? <div className="space-y-4" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2, 3, 4].map((line) => <Skeleton key={line} className="h-5 w-full" />)}</div>
        : loaded.map((item) => item.chapter
          ? <ChapterText key={chapterKey(item.ref)} chapter={item.chapter} saved={item.saved} title={formatReference(item.ref)}
            selected={selected && sameChapter(selected.ref, item.ref) ? selected.verse : null} onVerse={(verse) => setSelected({ ref: item.ref, verse })} />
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
      <FreePhoneDock {...phone} returnTo={here} row={<>{arrow("previous")}{pill("bg-card shadow-soft dark:bg-card")}{arrow("next")}</>} />
    </div>
    {settings && <ReaderSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings} onChange={updateSettings} />}
    {selected && selectedVerse && <VerseActions open onOpenChange={(open) => { if (!open) setSelected(null); }} version={version} chapterRef={selected.ref}
      verse={selectedVerse} saved={selectedChapter?.saved ?? []} signedIn={phone.signedIn} shareBase={shareBase} onSaved={() => refresh(selected.ref)} />}
  </div>;
}
