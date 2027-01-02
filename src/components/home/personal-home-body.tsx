"use client";
import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bookmark, BookMarked, MessageCircleQuestion, Plus, SlidersHorizontal, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useCustomizeHomeRequest } from "./customize-home-event";
import { nameInitials } from "@/lib/personal-home";
import { formatReference } from "@/lib/bible/reference";
import { BibleClientProvider, useBibleClient } from "@/lib/bible/client";
import type { VerseOfTheDay } from "@/lib/bible/verse-of-the-day";
import type { PersonalAppId, PersonalGroupId } from "@/lib/phone-apps";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetTrigger, PhoneSheetCheck, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { HomeGroup, HomeLine, HomeTile } from "./home-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { savePersonalHomePrefs, type PersonalPrefs } from "./home-prefs";
import { WelcomeCard, type WelcomeStarts } from "./welcome-card";

export type PersonalApp = { id: string; label: string; href: string };
/** The person's home church for the row above Favorites; `null` while they have none. */
export type HomeChurch = { name: string; href: string; logoUrl?: string | null };
export type PersonalGroup = { id: Exclude<PersonalGroupId, "favorites">; title: string; action?: { label: string; href: string }; node: React.ReactNode };

/**
 * From 1024px the phone's list becomes cards: the verse beside the church and serving rows (stacked, the same height), then Favorites across and the
 * groups two by two. Cards inside a card stay flat (founder's elevation rule), and an empty group says so in a quiet line.
 */
const card = "lg:mx-0 lg:rounded-[17px] lg:border lg:bg-card lg:px-4 lg:shadow-soft";
const columns = [
  "lg:grid lg:grid-cols-6 lg:items-start lg:gap-4",
  "lg:[&>[data-home-side=stacked]]:self-stretch",
  "lg:[&>[data-home-verse]]:col-span-4 lg:[&>[data-home-verse]]:mb-0 lg:[&:not(:has(>[data-home-side=stacked]))>[data-home-verse]]:col-span-6",
  "lg:[&>section]:col-span-3 lg:[&>section]:mx-0 lg:[&>section]:rounded-[17px] lg:[&>section]:border lg:[&>section]:bg-card lg:[&>section]:px-4 lg:[&>section]:shadow-soft",
  "lg:[&>section[data-home-group=favorites]]:col-span-6 lg:[&>section:last-of-type:nth-of-type(even)]:col-span-6 lg:[&_[data-home-group=favorites]_ul]:flex-wrap",
  "lg:[&>section_[data-slot=card]]:border-0 lg:[&>section_[data-slot=card]]:bg-transparent lg:[&>section_[data-slot=card]]:shadow-none",
  "lg:[&_[data-home-empty]_[data-slot=card-content]]:px-0",
].join(" ");
/** The verse of the day: the reference's gradient card, the verse in a serif, the reference as a link and a save that uses the Bible's own bookmarks. */
function VerseCard({ verse }: { verse: VerseOfTheDay }) {
  const t = useTranslations("PersonalHome.body"), client = useBibleClient();
  const range = React.useMemo(() => ({ ...verse.ref, verse: verse.verse }), [verse]);
  const [bookmark, setBookmark] = React.useState<string | null>(null), [ready, setReady] = React.useState(false), [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    void client.personal.listForChapter(verse.version, verse.ref).then((items) => {
      if (!live) return;
      const found = items.find((item) => item.kind === "bookmark" && item.range.verse === verse.verse && (item.range.endVerse ?? item.range.verse) === verse.verse);
      setBookmark(found?.id ?? null); setReady(true);
    }).catch(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, [client, verse]);
  async function toggle() {
    setFailed(false);
    try {
      if (bookmark) { await client.personal.remove(bookmark); setBookmark(null); }
      else setBookmark((await client.personal.addBookmark(verse.version, range)).id);
    } catch { setFailed(true); }
  }
  const reference = formatReference({ ...verse.ref, verse: verse.verse });
  return (
    <div data-home-verse="" className="mb-[18px] rounded-[17px] border bg-[radial-gradient(ellipse_at_100%_0%,color-mix(in_srgb,var(--primary)_18%,var(--card)),var(--card)_60%)] p-[18px]">
      <p className="text-muted-foreground flex items-center justify-between text-xs font-medium"><span>{t("verseOfTheDay")}</span><BookMarked aria-hidden="true" className="size-[19px]" /></p>
      <p className="my-3.5 font-serif text-[21px] leading-[1.45] tracking-[-0.15px]">{t("verseQuote", { text: verse.text })}</p>
      <div className="-mb-2.5 flex items-center justify-between">
        <Link href={verse.href} prefetch={false} className="flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{reference}<ChevronRight aria-hidden="true" className="size-[13px] rtl:rotate-180" /></Link>
        <button type="button" disabled={!ready} aria-pressed={bookmark !== null} aria-label={bookmark ? t("unsaveVerse") : t("saveVerse")} onClick={() => void toggle()}
          className={cn("-me-3 flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", bookmark && "text-primary")}>
          <Bookmark aria-hidden="true" className="size-5" fill={bookmark ? "currentColor" : "none"} /></button>
      </div>
      {failed && <p role="alert" className="text-destructive text-sm">{t("couldNotSave")}</p>}
    </div>
  );
}

/**
 * The personal Home body on phones (UI rework R2, the founder's navigation reference): the verse of the day, then collapsible Favorites, Continue learning,
 * My communities, Upcoming events and Recently saved, and Customize Home. The groups' contents are server-rendered and passed in; every tap opens the real screen.
 */
export function PersonalHomeBody({ owner, verse, groups, favorites: initialFavorites, collapsed: initialCollapsed, apps, church, serving, questions = 0, welcome }: {
  owner: string; verse: VerseOfTheDay | null; groups: PersonalGroup[]; favorites: PersonalAppId[]; collapsed: PersonalGroupId[]; apps: PersonalApp[];
  /** The one-time welcome card, for a person who has not closed it. */
  welcome?: WelcomeStarts;
  /** Undefined while the church directory is off (no row), `null` with no home church ("Find a church"), otherwise that church. */
  church?: HomeChurch | null;
  /** The next shift (or what waits for an answer), only for a person who has one: nobody else sees serving on Home. */
  serving?: { line: string } | null;
  /** How many questions from ministries wait for this person's answer; no row when none do. */
  questions?: number;
}) {
  const t = useTranslations("PersonalHome.body");
  const [favorites, setFavorites] = React.useState(initialFavorites), [collapsed, setCollapsed] = React.useState(initialCollapsed), [customizeSheet, setCustomizing] = React.useState(false), [askClosed, setAskClosed] = React.useState(false), [notSaved, setNotSaved] = React.useState(false);
  const customizeAsked = useCustomizeHomeRequest(() => setCustomizing(true)), customizing = customizeSheet || (customizeAsked && !askClosed);
  // Closing the sheet gives the focus back to what opened it without scrolling: by itself it went to the button at the end of the Home and took the page there.
  const opener = React.useRef<HTMLElement | null>(null);
  const save = (prefs: PersonalPrefs) => { setNotSaved(false); void savePersonalHomePrefs(prefs).catch(() => setNotSaved(true)); };
  const open = (id: PersonalGroupId) => !collapsed.includes(id);
  const [welcomeOpen, setWelcomeOpen] = React.useState(Boolean(welcome)), [welcomeFailed, setWelcomeFailed] = React.useState(false);
  const closeWelcome = () => {
    setWelcomeFailed(false); setWelcomeOpen(false);
    savePersonalHomePrefs({ welcomeClosed: true }).catch(() => { setWelcomeOpen(true); setWelcomeFailed(true); });
  };
  // "Find a church" is on the welcome card while it is open, so the empty church row waits until it is closed; a chosen home church always shows.
  const churchRow = welcomeOpen && welcome?.church && church === null ? undefined : church;
  const toggle = (id: PersonalGroupId, show: boolean) => { const next = show ? collapsed.filter((item) => item !== id) : [...collapsed, id]; setCollapsed(next); save({ collapsedGroups: next }); };
  const toggleApp = (id: string) => {
    const next = favorites.includes(id as PersonalAppId) ? favorites.filter((item) => item !== id) : [...favorites, id as PersonalAppId];
    setFavorites(next); save({ favorites: next });
  };
  // Beside the verse only when there are two rows to stack; one alone is a normal row under it.
  const stacked = Boolean(verse && serving && churchRow !== undefined);
  const shown = favorites.flatMap((id) => apps.filter((app) => app.id === id));
  return (
    <BibleClientProvider owner={owner}>
      <div data-personal-home-body className={cn("flex flex-col gap-1.5", columns)}>
        {welcomeOpen && welcome && <WelcomeCard {...welcome} failed={welcomeFailed} onClose={closeWelcome} className="mb-3 lg:col-span-6 lg:mb-0" />}
        {verse && <VerseCard verse={verse} />}
        {notSaved && <p role="alert" className="text-destructive text-sm">{t("couldNotSavePrefs")}</p>}
        {questions > 0 && <div data-home-questions="" className={cn("-mx-4 border-t border-[var(--hv-row-line)] px-[15px] py-1.5 lg:col-span-6 lg:py-3", card)}>
          <HomeLine href="/account/notifications" title={t("questions")} subtitle={t("questionsWaiting", { count: questions })} left={<AppTile app={{ icon: MessageCircleQuestion, tone: "violet" }} />} />
        </div>}
        {(churchRow !== undefined || serving) && <div data-home-side={stacked ? "stacked" : "rows"} className={stacked ? "contents lg:col-span-2 lg:flex lg:flex-col lg:gap-4" : "contents lg:col-span-6 lg:flex lg:flex-col lg:gap-4"}>
        {churchRow !== undefined && <div data-home-church="" className={cn("-mx-4 border-t border-[var(--hv-row-line)] px-[15px] py-1.5 lg:flex lg:flex-1 lg:items-center lg:py-3", card)}>
          <HomeLine href={churchRow?.href ?? "/account/churches"} title={churchRow?.name ?? t("findChurch")}
            left={churchRow?.logoUrl
              // eslint-disable-next-line @next/next/no-img-element -- a same-origin file route: no remote image and no optimizer
              ? <img src={churchRow.logoUrl} alt="" className="size-8 shrink-0 rounded-[9px] object-cover" />
              : churchRow ? <span aria-hidden="true" data-home-church-initials="" className="bg-muted text-foreground grid size-8 shrink-0 place-items-center rounded-[9px] text-xs font-semibold">{nameInitials(churchRow.name)}</span>
              : <HomeTile app="churches" />} />
        </div>}
        {serving && <div data-home-serving="" className={cn("-mx-4 border-t border-[var(--hv-row-line)] px-[15px] py-1.5 lg:flex lg:flex-1 lg:items-center lg:py-3", card)}>
          <HomeLine href="/account/serving" title={t("yourServing")} subtitle={serving.line} left={<HomeTile app="serving" />} />
        </div>}
        </div>}
        <HomeGroup id="favorites" title={t("favorites")} open={open("favorites")} onOpenChange={(show) => toggle("favorites", show)} action={{ label: t("customizeHome"), onClick: () => setCustomizing(true) }}>
          {shown.length > 0 ? <ul className="grid grid-flow-col auto-cols-[calc((100%-12px)/4)] gap-1 overflow-x-auto pb-1 lg:flex">{shown.map((app) => <li key={app.id}>
            <Link href={app.href} prefetch={false} data-home-favorite={app.id} className="flex min-h-[66px] min-w-0 lg:min-w-[60px] flex-col items-center gap-[7px] rounded-xl px-1 py-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <HomeTile app={app.id} size="lg" soft /><span className="max-w-full truncate text-[min(0.75rem,3.4vw)] tracking-[-0.3px] lg:max-w-[72px] lg:text-xs lg:tracking-normal">{app.label}</span></Link></li>)}</ul>
            : <p className="text-muted-foreground flex min-h-12 items-center text-sm">{t("noFavorites")}</p>}
        </HomeGroup>
        {groups.map((group) => <HomeGroup key={group.id} id={group.id} title={group.title} open={open(group.id)} onOpenChange={(show) => toggle(group.id, show)} action={group.action ? { label: group.action.label, href: group.action.href } : undefined}>{group.node}</HomeGroup>)}
        <PhoneSheet open={customizing} onOpenChange={(value) => { setCustomizing(value); if (!value) setAskClosed(true); }}>
          <PhoneSheetTrigger asChild><button type="button" className="bg-muted text-foreground mt-3 flex min-h-12 w-full lg:hidden items-center justify-center gap-2 rounded-xl text-[15px] font-[550] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <SlidersHorizontal aria-hidden="true" className="size-[15px]" />{t("customizeHome")}</button></PhoneSheetTrigger>
          <PhoneSheetContent title={t("customizeHome")} closeLabel={t("close")} onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }} onCloseAutoFocus={(event) => { event.preventDefault(); opener.current?.focus({ preventScroll: true }); }} className="lg:mx-auto lg:max-w-lg">
            <p className="text-muted-foreground mb-3 text-sm">{t("chooseFavorites")}</p>
            <ul>{apps.map((app) => {
              const chosen = favorites.includes(app.id as PersonalAppId);
              return <li key={app.id}><button type="button" role="checkbox" aria-checked={chosen} onClick={() => toggleApp(app.id)} data-home-customize-app={app.id} className={cn(phoneSheetOption, "min-h-12")}>
                <HomeTile app={app.id} /><span className="flex-1 text-start">{app.label}</span>
                {chosen ? <PhoneSheetCheck show /> : <Plus aria-hidden="true" className="text-muted-foreground ms-auto size-[17px]" />}</button></li>;
            })}</ul>
            <PhoneSheetClose asChild><Button type="button" className="mt-3 min-h-12 w-full rounded-xl text-[15px] font-[600]">{t("done")}</Button></PhoneSheetClose>
          </PhoneSheetContent>
        </PhoneSheet>
      </div>
    </BibleClientProvider>
  );
}
