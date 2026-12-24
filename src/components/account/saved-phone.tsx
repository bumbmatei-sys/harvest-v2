/** Harvest-owned composition of the shared tool-screen parts (tool-screen.tsx), ChipRow (product-list5), Card, Button, EmptyState (empty-state15) and Alert; no new kit code. Layout source: docs/design/reference/navigation/missing-screens-reference.html (Personal -> Saved). Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, Bookmark, ChevronRight, Compass, NotebookPen, Search } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CalmCover } from "@/components/cards/calm-cover";
import { ChipRow } from "@/components/discover/discover-chips";
import { useListingHref } from "@/components/discover/item-href";
import { personalItemHref } from "@/lib/personal-home";
import type { DiscoverRowItem } from "@/components/discover/discover-rows";
import { EmptyState } from "@/components/empty-state";
import { ResponsivePanel } from "@/components/responsive-panel";
import { useApplicationSettings } from "@/components/personal/application-settings";
import { SheetPanel, ToolGroup, ToolRow, ToolRows, ToolScreen, sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { savedVerseTiles, type SavedVerse } from "@/lib/saved-verses";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SettingsList } from "@/components/settings/settings-list";
import { SavedPostList, type useSavedPosts } from "@/components/account/saved-community-posts";

export type SavedPinType = "note" | "prayer" | "reminder";
export type SavedPin = {
  id: string;
  itemType: SavedPinType;
  itemId: string;
  title: string;
  /** The start of a note or prayer, for the sheet. */
  text?: string;
  createdAt: string;
  dueOn?: string | null;
};

/** The course the person is part way through, for the "Continue lesson" card. */
export type SavedResume = { slug: string; title: string; completed: number; lessons: number };

const kinds = ["course", "community", "product", "bookmark", "highlight", "note", "prayer", "reminder"] as const;
type Kind = (typeof kinds)[number];
const tiles: Record<Kind, string> = { course: "learning", community: "communities", product: "docs", bookmark: "bible", highlight: "bible", note: "notes", prayer: "prayer", reminder: "reminder" };
const pinHref = { note: "/account/notes", prayer: "/account/prayer", reminder: "/account/calendar" } as const;
type Entry = { key: string; kind: Kind; title: string; detail: string; text?: string; href: string; url: string; body: Record<string, string> };

/**
 * Saved, at every width: the search, a chip per kind the person has saved, the lesson to continue, then every bookmark in one list. A row opens a sheet (a dialog on desktop)
 * with the item, a way to open it and Remove from Saved (the existing pins and saves routes; nothing is removed from the item itself).
 */
export function SavedPhone({ verses = [], items, more, pins, resume, discoverOpen, posts, notes = false }: { verses?: readonly SavedVerse[]; items: readonly DiscoverRowItem[]; more: boolean; pins: readonly SavedPin[]; resume: SavedResume | null; discoverOpen: boolean; posts: ReturnType<typeof useSavedPosts>; /** The Notes screen is open here. */ notes?: boolean }) {
  const t = useTranslations("AccountScreens.saved"), hrefOf = useListingHref();
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set()), [filter, setFilter] = useState<Kind | "all" | "post">("all"), [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const entries: Entry[] = [
    ...items.map((item): Entry => ({ key: `${item.type}:${item.id}`, kind: item.type, title: item.name, detail: item.hostName ?? t(`kind.${item.type}`), text: item.summary ?? undefined,
      href: hrefOf(item), url: "/api/discover/saves", body: { type: item.type, id: item.id } })),
    ...pins.map((pin): Entry => ({ key: `${pin.itemType}:${pin.itemId}`, kind: pin.itemType, title: pin.title.trim() || t("pins.untitled"), detail: t(`kind.${pin.itemType}`), text: pin.text?.trim() || undefined,
      // A prayer or reminder opens itself (the reminder on its day), not only the screen.
      href: pin.itemType === "note" ? pinHref.note : personalItemHref(pin.itemType, pin.itemId, pin.dueOn ?? null), url: "/api/account/pins", body: { itemType: pin.itemType, itemId: pin.itemId } })),
    ...verses.map((verse): Entry => ({ key: `verse:${verse.id}`, kind: verse.kind, title: verse.title, detail: t("fromBible", { version: verse.version }), text: verse.text,
      href: verse.href, url: "/api/account/bible/saved", body: { id: verse.id } })),
  ].filter((entry) => !removed.has(entry.key));
  const present = kinds.filter((kind) => entries.some((entry) => entry.kind === kind) || (kind === "course" && !!resume));
  const hasPosts = posts.items.length > 0;
  const active = filter === "post" ? (hasPosts ? "post" : "all") : filter !== "all" && present.includes(filter) ? filter : "all";
  const wanted = query.trim().toLocaleLowerCase();
  const shownPosts = posts.items.filter((post) => !wanted || (post.available && `${post.title} ${post.communityName}`.toLocaleLowerCase().includes(wanted))).length;
  const featured = resume && !wanted && (active === "all" || active === "course") ? resume : null;
  const shown = entries.filter((entry) => (active === "all" || entry.kind === active) && (!wanted || `${entry.title} ${entry.detail}`.toLocaleLowerCase().includes(wanted)));
  const current = entries.find((entry) => entry.key === open) ?? null;

  // "Saved · 3" over everything; under a chip, the chip's own name and count.
  const mainCount = shown.length + (active === "all" ? shownPosts : 0);
  const heading = t("groupCount", { name: active === "all" ? t("heading") : t(`chips.${active}`), count: active === "post" ? shownPosts : mainCount });
  const postsOnly = entries.length === 0 && hasPosts;
  const desktopHeading = "text-muted-foreground px-1 text-sm font-medium max-lg:hidden";

  async function remove(entry: Entry) {
    setBusy(true); setError(false);
    try {
      const response = await fetch(entry.url, { method: "DELETE", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(entry.body) });
      if (!response.ok) throw new Error("REMOVE");
      setRemoved((list) => new Set(list).add(entry.key)); setOpen(null);
    } catch { setError(true); }
    setBusy(false);
  }

  const chips = (["all", ...present, ...(hasPosts ? ["post" as const] : [])] as const).map((id) => ({ id, label: t(`chips.${id}`), active: active === id, onSelect: () => setFilter(id) }));
  const settings = useApplicationSettings("saved");
  const moreActions = [
    { id: "discover", label: t("explore"), icon: Compass, href: "/discover", hidden: !discoverOpen },
    { id: "notes", label: t("notes"), icon: NotebookPen, href: "/account/notes" },
    settings,
  ];
  return <div data-saved-phone="">
    <ToolScreen search={{ value: query, onChange: setQuery, label: t("searchLabel"), placeholder: t("searchPlaceholder") }} more={moreActions} moreTitle={t("heading")}>
      {entries.length === 0 && !resume && !hasPosts
        ? <EmptyState icon={Bookmark} illustration="emptySaved" headingLevel={2} title={t("empty")}
          action={discoverOpen ? <Button asChild className="min-h-11"><Link href="/discover" prefetch={false}>{t("explore")}</Link></Button> : undefined} />
        : <>
          {/* Desktop: the search the phone header offers. */}
          <InputGroup className="h-11 max-lg:hidden" data-desktop-search="">
            <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label={t("searchLabel")} placeholder={t("searchPlaceholder")} value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
          </InputGroup>
          <ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" />
          {featured && <Card className="relative isolate min-h-[172px] justify-between gap-6 overflow-hidden rounded-[18px] border-0 p-[17px] text-[var(--ob-cover-fg)]" data-saved-resume="">
            {/* The blue dusk of the mockup: the shade sits behind the words only and fades out to the right, so the sky and sun stay clear. */}
            <CalmCover seed={featured.title} className="absolute inset-0 -z-20" />
            <div aria-hidden="true" data-resume-shade="" className="absolute inset-0 -z-10 bg-linear-to-r from-[var(--ob-cover-shade)] from-0% via-[var(--ob-cover-shade)] via-40% to-transparent to-80%" />
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[1.6px]"><BookOpen aria-hidden="true" className="size-4" />{t("continueLesson")}</p>
            <div className="max-w-[60%]"><p className="font-serif text-[26px] leading-[1.1] break-words">{featured.title}</p>
              <p className="mt-2 text-xs">{t("lessons", { done: featured.completed, total: featured.lessons })}</p></div>
            <Link href={`/courses/${encodeURIComponent(featured.slug)}/learn`} prefetch={false} className="flex min-h-11 items-center gap-1 self-start text-[13px] font-semibold outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:after:ring-[3px] focus-visible:after:ring-inset focus-visible:after:ring-ring/50">{t("resume")}<ChevronRight aria-hidden="true" className="size-4" /></Link>
          </Card>}
          {active !== "post" && !postsOnly && <><h2 className={desktopHeading}>{heading}</h2><ToolGroup title={heading}>
            {shown.length === 0 ? <div role="status"><EmptyState icon={Bookmark} {...(entries.length === 0 ? { illustration: "emptySaved" as const } : { size: "compact" as const })} headingLevel={3} title={t(entries.length === 0 ? "empty" : "noMatch")} description={entries.length === 0 ? undefined : t("noMatchHint")} /></div>
              : <ToolRows label={t("listLabel")}>{shown.map((entry) => <ToolRow key={entry.key} app={entry.kind === "bookmark" || entry.kind === "highlight" ? savedVerseTiles[entry.kind] : phoneAppPresentation(tiles[entry.kind])} title={entry.title} subtitle={entry.detail}
                onOpen={() => { setError(false); setOpen(entry.key); }} data={{ "data-saved-row": entry.kind }} end={<Bookmark aria-hidden="true" className="size-4" />} />)}</ToolRows>}
            {more && <Button asChild variant="outline" className="mt-3 min-h-11 w-full rounded-full"><Link href="/discover?saved=1" prefetch={false}>{t("seeAll")}</Link></Button>}
          </ToolGroup></>}
          {(active === "all" || active === "post") && <SavedPostList posts={posts} wanted={wanted} title={active === "post" || postsOnly ? heading : t("chips.post")} />}
        </>}
      {/* Desktop: the phone's ••• sheet is not there, so the notes keep their link; only over everything. */}
      {notes && active === "all" && <div className="max-lg:hidden"><SettingsList groups={[{ id: "other", label: t("other"), rows: [{ id: "notes", kind: "link", icon: NotebookPen, label: t("notes"), href: "/account/notes" }] }]} /></div>}
    </ToolScreen>
    <ResponsivePanel name="data-saved-detail" title={current ? t(`kind.${current.kind}`) : ""} open={!!current} onOpenChange={(value) => { if (!value && !busy) setOpen(null); }}>
      {current &&
        <div className="flex flex-col gap-3 pb-2">
          <SheetPanel>
            <h2 className="text-[17px] font-semibold break-words">{current.title}</h2>
            {current.detail !== t(`kind.${current.kind}`) && <p className="text-xs text-muted-foreground">{current.detail}</p>}
            {current.text && <p className="whitespace-pre-line break-words text-sm leading-relaxed">{current.text}</p>}
          </SheetPanel>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{t("saveFailed")}</AlertDescription></Alert>}
          <Button asChild className={sheetPrimary}><Link href={current.href} prefetch={false}>{t("openItem")}</Link></Button>
          <Button type="button" variant="secondary" disabled={busy} className={sheetSecondary} onClick={() => void remove(current)}>{t("remove")}</Button>
        </div>}
    </ResponsivePanel>
  </div>;
}
