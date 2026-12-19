"use client";
import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Bookmark, BookMarked, Plus, Settings2, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatReference } from "@/lib/bible/reference";
import { BibleClientProvider, useBibleClient } from "@/lib/bible/client";
import type { VerseOfTheDay } from "@/lib/bible/verse-of-the-day";
import { maxHomeFavorites, type HomeGroupId } from "@/lib/home-apps";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetTrigger, PhoneSheetCheck, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { HomeGroup, HomeTile } from "./home-group";
import { personalHomeApps } from "@/lib/personal-home-apps";
import { saveHomePrefs } from "./home-prefs";

export type PersonalGroup = { id: Exclude<HomeGroupId, "favorites" | "work" | "projects" | "recent" | "pinned">; title: string; action?: { label: string; href: string }; node: React.ReactNode };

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
      <div className="flex items-center justify-between">
        <Link href={verse.href} prefetch={false} className="flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{reference}<ChevronRight aria-hidden="true" className="size-[13px] rtl:rotate-180" /></Link>
        <button type="button" disabled={!ready} aria-pressed={bookmark !== null} aria-label={bookmark ? t("unsaveVerse") : t("saveVerse")} onClick={() => void toggle()}
          className={cn("flex size-11 items-center justify-center rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", bookmark && "text-primary")}>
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
export function PersonalHomeBody({ owner, verse, groups, favorites: initialFavorites, collapsed: initialCollapsed, apps }: {
  owner: string; verse: VerseOfTheDay | null; groups: PersonalGroup[]; favorites: string[]; collapsed: HomeGroupId[]; apps: readonly string[];
}) {
  const t = useTranslations("PersonalHome.body"), nav = useTranslations("PersonalHome.apps");
  const [favorites, setFavorites] = React.useState(initialFavorites), [collapsed, setCollapsed] = React.useState(initialCollapsed), [customizing, setCustomizing] = React.useState(false);
  const available = personalHomeApps.filter((app) => apps.includes(app.id));
  const open = (id: HomeGroupId) => !collapsed.includes(id);
  const toggle = (id: HomeGroupId, show: boolean) => { const next = show ? collapsed.filter((item) => item !== id) : [...collapsed, id]; setCollapsed(next); void saveHomePrefs(null, { collapsedGroups: next }).catch(() => undefined); };
  const toggleApp = (id: string) => {
    const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : favorites.length < maxHomeFavorites ? [...favorites, id] : favorites;
    setFavorites(next); void saveHomePrefs(null, { favorites: next }).catch(() => undefined);
  };
  const shown = favorites.flatMap((id) => available.filter((app) => app.id === id));
  const tone = (id: string) => Math.max(0, personalHomeApps.findIndex((app) => app.id === id));
  return (
    <BibleClientProvider owner={owner}>
      <div data-personal-home-body className="flex flex-col gap-1.5">
        {verse && <VerseCard verse={verse} />}
        <HomeGroup id="favorites" title={t("favorites")} open={open("favorites")} onOpenChange={(show) => toggle("favorites", show)} action={{ label: t("customizeHome"), onClick: () => setCustomizing(true) }}>
          {shown.length > 0 ? <ul className="flex gap-1 overflow-x-auto pb-1">{shown.map((app) => <li key={app.id}>
            <Link href={app.href} prefetch={false} data-home-favorite={app.id} className="flex min-h-[66px] min-w-[60px] flex-col items-center gap-[7px] rounded-xl px-1 py-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <HomeTile icon={app.icon} tone={tone(app.id)} size="lg" /><span className="max-w-[72px] truncate">{nav(app.id)}</span></Link></li>)}</ul>
            : <p className="text-muted-foreground flex min-h-12 items-center text-sm">{t("noFavorites")}</p>}
        </HomeGroup>
        {groups.map((group) => <HomeGroup key={group.id} id={group.id} title={group.title} open={open(group.id)} onOpenChange={(show) => toggle(group.id, show)} action={group.action ? { label: group.action.label, href: group.action.href } : undefined}>{group.node}</HomeGroup>)}
        <PhoneSheet open={customizing} onOpenChange={setCustomizing}>
          <PhoneSheetTrigger asChild><button type="button" className="bg-muted text-foreground mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-[550] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Settings2 aria-hidden="true" className="size-[15px]" />{t("customizeHome")}</button></PhoneSheetTrigger>
          <PhoneSheetContent title={t("customizeHome")} closeLabel={t("close")}>
            <p className="text-muted-foreground mb-3 text-sm">{t("chooseFavorites", { max: maxHomeFavorites })}</p>
            <ul>{available.map((app) => {
              const chosen = favorites.includes(app.id), full = !chosen && favorites.length >= maxHomeFavorites;
              return <li key={app.id}><button type="button" role="checkbox" aria-checked={chosen} disabled={full} onClick={() => toggleApp(app.id)} data-home-customize-app={app.id} className={cn(phoneSheetOption, "min-h-12 disabled:opacity-50")}>
                <HomeTile icon={app.icon} tone={tone(app.id)} /><span className="flex-1 text-start">{nav(app.id)}</span>
                {chosen ? <PhoneSheetCheck show /> : <Plus aria-hidden="true" className="text-muted-foreground ms-auto size-[17px]" />}</button></li>;
            })}</ul>
            <PhoneSheetClose asChild><button type="button" className="bg-[var(--hv-blue)] text-primary-foreground mt-3 flex min-h-12 w-full items-center justify-center rounded-xl text-[15px] font-[600]">{t("done")}</button></PhoneSheetClose>
          </PhoneSheetContent>
        </PhoneSheet>
      </div>
    </BibleClientProvider>
  );
}
