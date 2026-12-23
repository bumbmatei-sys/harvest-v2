/** Phones use SavedPhone (the navigation reference); desktop keeps this layout. Reuse only: the rows are Discover's CommunityRows and ProductRows (list-block16 and avatar5, approved 2026-12-03) with their SaveToggle, the other saved things a SettingsList row (list-block2) and the empty state the shared EmptyState (empty-state15). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, Bookmark, NotebookPen } from "lucide-react";
import { saveKey } from "@/lib/discover-ui";
import { CommunityRows, ProductRows, type DiscoverRowItem, type SaveControl } from "@/components/discover/discover-rows";
import { SettingsList } from "@/components/settings/settings-list";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { SavedPins, type SavedPin } from "@/components/account/saved-pins";
import { SavedPhone, type SavedResume } from "@/components/account/saved-phone";
import type { SavedVerse } from "@/lib/saved-verses";
import { SavedPostList, useSavedPosts, type SavedPostPage } from "@/components/account/saved-community-posts";

/**
 * The free app's Saved items (FA-4; prototype personal-account.js `saved`): the person's private pins (`note`, `prayer`, `reminder`),
 * their Discover saves as phone rows (communities, then courses and products) when Discover is open, each bookmark unsaving in place
 * through the existing saves route, then "Your other saved things" (notes). `more` links to the full saved view on Discover when there
 * are more than one page.
 */
export function SavedItems({
  items,
  more,
  pins = [],
  discoverOpen = true,
  resume = null,
  notes = false,
  verses = [],
  posts: initialPosts = { items: [], next: null },
}: {
  /** The Bible's bookmarks, highlights and reflections. */
  verses?: readonly SavedVerse[];
  /** Saved community posts, the first page. */
  posts?: SavedPostPage;
  /** The Notes screen is open here. */
  notes?: boolean;
  items: readonly DiscoverRowItem[];
  more: boolean;
  pins?: readonly SavedPin[];
  discoverOpen?: boolean;
  resume?: SavedResume | null;
}) {
  const t = useTranslations("AccountScreens.saved");
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set(items.map(saveKey))), [error, setError] = useState(false);
  const [pinCount, setPinCount] = useState(pins.length);
  const posts = useSavedPosts(initialPosts);
  async function toggle(item: DiscoverRowItem) {
    const key = saveKey(item), on = !saved.has(key);
    const flip = (value: boolean) => setSaved((current) => { const next = new Set(current); if (value) next.add(key); else next.delete(key); return next; });
    flip(on); setError(false);
    try {
      const response = await fetch("/api/discover/saves", { method: on ? "POST" : "DELETE", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ type: item.type, id: item.id }) });
      if (!response.ok) throw new Error("SAVE");
    } catch { flip(!on); setError(true); }
  }
  const control: SaveControl = { saved, signedIn: true, signInHref: "/sign-in?next=%2Faccount%2Fsaved", onToggle: (item) => void toggle(item) };
  const people = items.filter((item) => item.type === "community"), growth = items.filter((item) => item.type !== "community");
  const empty = items.length === 0 && pinCount === 0 && verses.length === 0 && posts.items.length === 0;
  return <div className="min-w-0" data-saved-items="">
    <div className="lg:hidden"><SavedPhone verses={verses} items={items} more={more} pins={pins} resume={resume} discoverOpen={discoverOpen} posts={posts} /></div>
    <div className="min-w-0 space-y-5 max-lg:hidden" data-saved-desktop="">
    <SavedPins initial={pins} onCountChange={setPinCount} />
    {posts.items.length > 0 && <section aria-labelledby="saved-posts" className="space-y-2">
      <h2 id="saved-posts" className="px-1 text-xs font-medium text-muted-foreground">{t("chips.post")}</h2>
      <SavedPostList posts={posts} bare />
    </section>}
    {error && <p role="alert" className="text-xs text-destructive">{t("saveFailed")}</p>}
    {empty
      ? <EmptyState icon={Bookmark} illustration="emptyList" size="compact" headingLevel={2} title={t("empty")}
        action={discoverOpen ? <Button asChild className="min-h-11"><Link href="/discover" prefetch={false}>{t("explore")}</Link></Button> : undefined} />
      : <>
        {people.length > 0 && <section aria-labelledby="saved-communities" className="space-y-2">
          <h2 id="saved-communities" className="px-1 text-xs font-medium text-muted-foreground">{t("communities")}</h2>
          <CommunityRows items={people} control={control} />
        </section>}
        {growth.length > 0 && <section aria-labelledby="saved-growth" className="space-y-2">
          <h2 id="saved-growth" className="px-1 text-xs font-medium text-muted-foreground">{t("growth")}</h2>
          <ProductRows items={growth} control={control} />
        </section>}
        {verses.length > 0 && <SettingsList groups={[{ id: "bible", label: t("bible"), rows: verses.map((verse) => ({ id: verse.id, kind: "link" as const, icon: BookOpen,
          label: `${verse.title} · ${t(`kind.${verse.kind}`)} · ${verse.version}`, href: verse.href })) }]} />}
        {more && <Button asChild variant="outline" className="min-h-11 w-full rounded-full lg:w-auto"><Link href="/discover?saved=1" prefetch={false}>{t("seeAll")}</Link></Button>}
      </>}
    {notes && <SettingsList groups={[{ id: "other", label: t("other"), rows: [{ id: "notes", kind: "link", icon: NotebookPen, label: t("notes"), href: "/account/notes" }] }]} />}
    </div>
  </div>;
}
