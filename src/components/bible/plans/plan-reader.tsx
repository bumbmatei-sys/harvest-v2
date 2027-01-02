/**
 * Harvest-owned: a day of a plan read as pages, one part under the next (founder, 23 Dec 2026), with native scroll snap and no touch handling. The
 * snap is mandatory, so the page never rests between two parts; inside a part taller than the screen it scrolls freely.
 * Composed from ChapterText, the reader's settings sheet and themes, the shared round buttons and shadcn Button. Notes: docs/ui-sources.
 */
"use client";
import { useFailure, worked } from "@/hooks/use-failure";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, ChevronUp, Share, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useBibleClient } from "@/lib/bible/client";
import { readingFontFamily, readingFontVariables } from "@/lib/bible/fonts";
import { formatReference } from "@/lib/bible/reference";
import { DEFAULT_READING_SETTINGS, LINE_HEIGHT } from "@/lib/bible/settings";
import { prefersReducedMotion } from "@/lib/motion";
import type { BibleChapter, ReadingSettings } from "@/lib/bible/types";
import { dayParts, DEVOTIONAL_PART, passagePart, type PlanDay, type PlanPassage } from "@/lib/reading-plan";
import { cn } from "@/lib/utils";
import { useReadingTheme } from "../bible-reader";
import { ChapterText } from "../chapter-text";
import { ReaderSettingsSheet } from "../reader-settings";
import { PlanCover } from "./plan-cover";
import { PlanMenu } from "./plan-menu";
import { planHref } from "./plan-rows";
import { useSharePlan } from "./share-plan";
import { planSaveNotice, usePlanRequest } from "./use-plan-request";
import { useBackOnline } from "@/hooks/use-back-online";
import { useSignedInAgain } from "@/hooks/use-signed-in-again";
import { dropPart, keepPart, pendingParts, sendKept, sendPart } from "@/lib/bible/pending-progress";
import { notify } from "@/lib/toast";
import { goUp } from "@/lib/go-up";

export type ReaderPlan = { id: string; title: string; cover: string | null; total: number; day: number; content: PlanDay; read: string[]; done: number[]; stars: number | null };

/** undefined while loading; `failed` when it could not be read, which is not the same as a version without it (`chapter: null`). */
type Passage = { chapter: BibleChapter | null; attribution: string | null; failed?: boolean } | undefined;
const only = (chapter: BibleChapter, ref: PlanPassage): BibleChapter => ref.verse === undefined ? chapter
  : { ...chapter, verses: chapter.verses.filter((verse) => verse.number >= ref.verse! && verse.number <= (ref.endVerse ?? ref.verse!)) };

function PassagePart({ passage, loaded, onRetry }: { passage: PlanPassage; loaded: Passage; onRetry: () => void }) {
  const t = useTranslations("ReadingPlans");
  const href = `/bible?ref=${passage.book}.${passage.chapter}${passage.verse ? `&verse=${passage.verse}` : ""}`;
  return <div>
    <h2 className="mb-4 text-center text-sm font-semibold tracking-wide text-[var(--reading-muted,var(--muted-foreground))] uppercase">{formatReference(passage)}</h2>
    {loaded === undefined ? <div className="space-y-3" role="status" aria-label={t("loadingText")}>{[0, 1, 2, 3].map((line) => <Skeleton key={line} className="h-5 w-full" />)}</div>
      : loaded.failed ? <div className="flex flex-col items-center gap-3 text-center" role="alert" data-plan-load-failed=""><p className="text-sm">{t("loadFailed")}</p>
        <Button type="button" variant="outline" className="min-h-11 rounded-full bg-transparent" onClick={onRetry}>{t("retry")}</Button></div>
      : loaded.chapter === null ? <p className="text-center text-sm">{t("noText")}</p>
      : <ChapterText chapter={only(loaded.chapter, passage)} saved={[]} selected={null} title={formatReference(passage)} />}
    {loaded?.attribution && <p className="mt-4 text-center"><span className="inline-block rounded-full border px-3 py-1 text-xs text-[var(--reading-muted,var(--muted-foreground))]" data-plan-licence="">{loaded.attribution}</span></p>}
    <p className="mt-4 text-center"><Button asChild variant="outline" className="min-h-11 rounded-full bg-transparent"><Link href={href} prefetch={false}>{t("readChapter")}</Link></Button></p>
  </div>;
}

export function PlanReader({ plan, sample, startPart, owner }: { /** The signed-in reader, null for a visitor. */ owner: string | null; plan: ReaderPlan; /** Reading day 1 without starting: nothing is kept. */ sample: boolean; startPart?: string }) {
  const signedIn = owner !== null;
  const t = useTranslations("ReadingPlans"), router = useRouter(), client = useBibleClient(), { send } = usePlanRequest(), share = useSharePlan();
  const parts = useMemo(() => dayParts(plan.content), [plan.content]);
  // The page after the parts is "Day complete"; a sample ends at its last part.
  const pages = parts.length + (sample ? 0 : 1);
  const [settings, setSettings] = useState<ReadingSettings | null>(null), [settingsOpen, setSettingsOpen] = useState(false), failure = useFailure();
  // The open screen keeps the choice either way; a save that fails says so and can be sent again.
  const save = (change: Partial<ReadingSettings>) => { const of = Object.keys(change).join("-"); void client.personal.saveSettings(change).then(() => worked("reading", of), () => failure("reading", () => save(change), of)); };
  const [passages, setPassages] = useState<Record<string, Passage>>({}), [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState(plan.read), [done, setDone] = useState(plan.done), [stars, setStars] = useState(plan.stars);
  const [at, setAt] = useState(() => Math.max(0, parts.indexOf(startPart ?? ""))), [within, setWithin] = useState(0);
  const scroller = useRef<HTMLDivElement>(null), sections = useRef<(HTMLElement | null)[]>([]), sent = useRef(new Set(plan.read));
  useReadingTheme(settings);
  const paged = settings?.continuousScroll ?? true;

  useEffect(() => { // Without the person's settings the plan is still read, with the usual ones.
    void client.personal.getSettings().then(setSettings).catch(() => setSettings(DEFAULT_READING_SETTINGS)); }, [client]);
  const version = settings?.version;
  useEffect(() => {
    if (!version) return;
    let stale = false;
    void (async () => {
      const groups = await client.listVersions().catch(() => []);
      const found = groups.flatMap((group) => group.versions).find((item) => item.code === version);
      // The licence line shows only where the version needs one.
      const attribution = found && !/public domain|cc0/i.test(found.licence.name) ? found.attribution : null;
      for (const ref of plan.content.passages) {
        const loaded = await client.getChapter(version, { book: ref.book, chapter: ref.chapter }).then((chapter) => ({ chapter, attribution }), () => ({ chapter: null, attribution: null, failed: true }));
        if (stale) return;
        setPassages((now) => ({ ...now, [passagePart(ref)]: loaded }));
      }
    })();
    return () => { stale = true; };
  }, [client, version, plan.content, attempt]);

  const finish = useCallback(async (part: string) => {
    if (sample || sent.current.has(part)) return;
    sent.current.add(part);
    const item = { plan: plan.id, day: plan.content.id ?? plan.day, part };
    const saved = await sendPart(item);
    if (saved.state !== "saved") notify.error(t("failed"), { id: planSaveNotice });
    // Refused: reading it again asks again. Not answered: it stays on this device and is sent when the connection returns, not on each scroll.
    if (saved.state === "refused" || (saved.state === "later" && !owner)) { sent.current.delete(part); return; }
    if (owner) { if (saved.state === "later") keepPart(owner, item); else dropPart(owner, item); }
    // One save per part, and the answers can arrive out of order. Reading only adds, so an older answer never takes a finished day back.
    setRead((now) => [...new Set([...now, part])]);
    if (saved.state === "saved") setDone((now) => [...new Set([...now, ...saved.done])]);
  }, [sample, t, owner, plan.id, plan.day, plan.content.id]);
  // What the device still keeps goes on opening, when the connection or the tab comes back, and after signing in again.
  const sendAgain = useCallback(async () => {
    if (owner && !sample) await sendKept(owner, (item, days) => { if (item.plan === plan.id) setDone((now) => [...new Set([...now, ...days])]); });
  }, [owner, sample, plan.id]);
  useEffect(() => { void sendAgain(); }, [sendAgain]);
  useBackOnline(() => void sendAgain());
  useSignedInAgain(() => void sendAgain());

  /** Where the reading stands: which page, how far into it, and whether its end has been on screen. */
  const measure = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    const middle = box.scrollTop + box.clientHeight / 2;
    let index = 0;
    sections.current.forEach((section, i) => { if (section && section.offsetTop <= middle) index = i; });
    const section = sections.current[index];
    if (!section) return;
    const room = section.offsetHeight - box.clientHeight;
    setAt(index);
    setWithin(room > 4 ? Math.min(1, Math.max(0, (box.scrollTop - section.offsetTop) / room)) : 1);
    const part = parts[index];
    // A passage still loading is short only because its words are not there yet.
    if (part && (part === DEVOTIONAL_PART || sections.current[index]?.dataset.ready === "true") && box.scrollTop + box.clientHeight >= section.offsetTop + section.offsetHeight - 8) void finish(part);
  }, [parts, finish]);
  useEffect(() => { const frame = requestAnimationFrame(measure); return () => cancelAnimationFrame(frame); }, [measure, passages, paged, at]);

  const smooth = () => prefersReducedMotion() ? "instant" as const : "smooth" as const;
  const go = useCallback((index: number) => {
    const next = Math.min(pages - 1, Math.max(0, index));
    if (!paged) { setAt(next); scroller.current?.scrollTo({ top: 0 }); return; }
    const section = sections.current[next];
    if (section) scroller.current?.scrollTo({ top: section.offsetTop, behavior: smooth() });
  }, [pages, paged]);
  const placed = useRef(false);
  useEffect(() => {
    // Opened on a part from the overview: start there, once.
    if (placed.current || !settings) return;
    placed.current = true;
    const index = parts.indexOf(startPart ?? "");
    if (index > 0 && settings.continuousScroll) { const section = sections.current[index]; if (section) scroller.current?.scrollTo({ top: section.offsetTop, behavior: "instant" }); }
    scroller.current?.focus({ preventScroll: true });
  }, [settings, parts, startPart]);

  const back = () => goUp(router, sample ? planHref(plan.id) : `${planHref(plan.id)}/overview`);
  const style = settings ? { fontFamily: readingFontFamily[settings.font], fontSize: `${settings.fontSize}px`, lineHeight: LINE_HEIGHT[settings.lineSpacing] } : undefined;
  const complete = done.includes(plan.day), last = plan.day >= plan.total, planDone = !sample && done.filter((day) => day <= plan.total).length === plan.total;
  const partName = (index: number) => index >= parts.length ? t("dayComplete", { day: plan.day }) : parts[index] === DEVOTIONAL_PART ? t("devotional")
    : formatReference(plan.content.passages.find((ref) => passagePart(ref) === parts[index])!);

  async function rate(value: number) { if (await send(`/api/account/reading-plans/${plan.id}`, "PATCH", { stars: value })) setStars(value); }

  const page = (index: number) => {
    const part = parts[index];
    if (part === DEVOTIONAL_PART) return <article className="font-serif">
      <h2 className="mb-5 text-[1.7em] leading-tight font-bold text-balance">{plan.content.devotional?.title || plan.title}</h2>
      {(plan.content.devotional?.text ?? plan.content.note ?? "").split(/\n{2,}/).map((block, i) => <p key={i} className="mb-[1em] whitespace-pre-line">{block}</p>)}
    </article>;
    if (part) { const ref = plan.content.passages.find((item) => passagePart(item) === part)!; return <PassagePart passage={ref} loaded={passages[part]} onRetry={() => { setPassages((now) => Object.fromEntries(Object.entries(now).filter(([, value]) => !value?.failed))); setAttempt((value) => value + 1); }} />; }
    return <div className="flex flex-col items-center gap-4 text-center font-sans text-base" data-plan-day-done="">
      <span className="relative size-24 overflow-hidden rounded-2xl shadow-soft"><PlanCover id={plan.id} title="" cover={plan.cover} />
        {complete && <span className="absolute inset-0 grid place-items-center"><span className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground"><Check aria-hidden="true" className="size-7" /></span></span>}</span>
      <h2 className="text-2xl font-bold">{planDone ? t("planComplete") : complete ? t("dayComplete", { day: plan.day }) : t("dayNumber", { day: plan.day })}</h2>
      {!complete && <Button type="button" variant="outline" className="min-h-11 rounded-full bg-transparent" onClick={() => void markDay()}>{t("markDay")}</Button>}
      {planDone && <div role="radiogroup" aria-label={t("rate")} className="flex">{[1, 2, 3, 4, 5].map((value) =>
        <button key={value} type="button" role="radio" aria-checked={stars === value} aria-label={t("rateStar", { count: value })} onClick={() => void rate(value)}
          className="grid size-11 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Star aria-hidden="true" className={cn("size-8", stars !== null && value <= stars ? "fill-current text-primary" : "text-[var(--reading-muted,var(--muted-foreground))]")} /></button>)}</div>}
      {complete && !last && <Button asChild className="min-h-12 w-full max-w-xs rounded-full text-base"><Link href={`${planHref(plan.id)}/read?day=${plan.day + 1}`} prefetch={false}>{t("nextDayButton", { day: plan.day + 1 })}</Link></Button>}
      <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => void share(plan.id, plan.title)}><Share aria-hidden="true" />{t("share")}</Button>
    </div>;
  };
  /** "Mark day read": what could not be saved earlier goes first, and it says so when it still cannot; then any part not yet read. */
  async function markDay() {
    await sendAgain();
    if (owner && pendingParts(owner).some((item) => item.plan === plan.id)) { notify.error(t("failed"), { id: planSaveNotice }); return; }
    for (const [i, item] of parts.entries()) if (!read.includes(item) && ready(i)) void finish(item);
  }
  const ready = (index: number) => { const part = parts[index]; return !part || part === DEVOTIONAL_PART || (passages[part] !== undefined && !passages[part]!.failed); };
  const section = (index: number) => <section key={index} ref={(node) => { sections.current[index] = node; }} data-plan-part={parts[index] ?? "done"} data-ready={ready(index)} aria-label={partName(index)}
    className={cn("relative flex min-h-full flex-col justify-center py-8 pr-11 pl-6 lg:px-11", paged && "snap-start snap-always", index < parts.length && parts[index] === DEVOTIONAL_PART && "justify-start")}>
    <div className="mx-auto w-full max-w-xl" style={index < parts.length ? style : undefined}>{page(index)}</div>
    {!paged && <div className="mx-auto mt-6 flex w-full max-w-xl justify-between gap-3">
      {index > 0 ? <Button type="button" variant="outline" className="min-h-11 rounded-full bg-transparent" onClick={() => go(index - 1)}>{t("previousPart")}</Button> : <span />}
      {index < pages - 1 && <Button type="button" variant="outline" className="min-h-11 rounded-full bg-transparent" onClick={() => { if (parts[index] && ready(index)) void finish(parts[index]); go(index + 1); }}>{t("nextPart")}</Button>}
    </div>}
    {/* A second stop at the end of a long part, so one fling ends there and the next one goes on. */}
    {paged && <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-px w-px snap-end snap-always" />}
  </section>;

  return <div data-plan-reader="" className={cn("fixed inset-0 z-40 flex flex-col bg-[var(--reading-bg,var(--background))] text-[var(--reading-fg,var(--foreground))]", readingFontVariables)}>
    <header className="mx-auto grid w-full max-w-2xl shrink-0 grid-cols-[minmax(5.5rem,auto)_minmax(0,1fr)_minmax(5.5rem,auto)] items-center gap-2 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2">
      <Button type="button" variant="outline" className="min-h-11 justify-self-start rounded-full bg-transparent" onClick={back}><ChevronUp aria-hidden="true" />{sample ? t("sampleTitle") : t("dayNumber", { day: plan.day })}</Button>
      <div className="min-w-0 text-center">
        <h1 className="truncate text-[15px] font-semibold">{partName(at)}</h1>
        {at < parts.length && <p className="text-xs text-[var(--reading-muted,var(--muted-foreground))]" data-plan-part-count="">{t("partOf", { part: at + 1, total: parts.length })}</p>}
      </div>
      <div className="justify-self-end">{!sample && signedIn && <PlanMenu planId={plan.id} title={plan.title} onTextSettings={() => setSettingsOpen(true)} />}</div>
    </header>
    <p className="sr-only" role="status">{t("partStatus", { part: at + 1, total: pages })}</p>
    <div ref={scroller} tabIndex={0} onScroll={measure} data-plan-scroller="" aria-label={t("parts")}
      className={cn("relative min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none", paged && "snap-y snap-mandatory")}>
      {paged ? Array.from({ length: pages }, (_, index) => section(index)) : section(at)}
    </div>
    {pages > 1 && <Dots pages={pages} at={at} within={within} label={t("parts")} name={(index) => t("goToPart", { part: index + 1 })} onGo={go} />}
    {paged && at < pages - 1 && <Button type="button" variant="outline" onClick={() => go(at + 1)}
      className="sr-only focus:not-sr-only focus:absolute focus:right-4 focus:bottom-[calc(1rem+env(safe-area-inset-bottom))] focus:h-11 focus:rounded-full focus:px-5 lg:not-sr-only lg:absolute lg:right-auto lg:left-[calc(50%+18.5rem)] lg:bottom-6 lg:h-11 lg:rounded-full lg:bg-card lg:px-5">{t("nextPart")}</Button>}
    {settings && <ReaderSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} settings={settings}
      onChange={(change) => { setSettings({ ...settings, ...change }); save(change); }} />}
  </div>;
}

/** One dot per part at the right edge; the open one is a longer pill with a mark that moves as the part is read. One 44px-wide touch area. */
function Dots({ pages, at, within, label, name, onGo }: { pages: number; at: number; within: number; label: string; name: (index: number) => string; onGo: (index: number) => void }) {
  return <nav aria-label={label} className="pointer-events-none absolute top-1/2 right-0 w-11 -translate-y-1/2 lg:right-[max(0px,calc(50%-21rem))]" data-plan-dots="">
    <button type="button" aria-label={name(Math.min(pages - 1, at + 1))} className="pointer-events-auto flex min-h-24 w-11 flex-col items-center justify-center gap-1.5 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        // By keyboard: the next part. By a tap: the part at that height.
        onGo(event.detail === 0 ? at + 1 : Math.floor((event.clientY - box.top) / box.height * pages));
      }}>
      {Array.from({ length: pages }, (_, index) => index === at
        ? <span key={index} data-plan-dot="open" className="relative h-10 w-2.5 rounded-full bg-[color-mix(in_oklab,var(--reading-fg,var(--foreground))_25%,transparent)]">
          {/* The dark part is where the reading stands within this part: it moves from the top of the pill to the bottom. */}
          <span className="absolute inset-x-0 h-4 rounded-full bg-[var(--reading-fg,var(--foreground))]" style={{ top: `${within * 24}px` }} /></span>
        : <span key={index} data-plan-dot="" className={cn("rounded-full bg-[var(--reading-muted,var(--muted-foreground))] opacity-60", pages > 6 && Math.abs(index - at) > 2 ? "size-1" : "size-2")} />)}
    </button>
  </nav>;
}
