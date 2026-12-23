/** Saved (FA-4): one screen at every width (SavedPhone), with the notes link added on desktop. Reuse only, no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { NotebookPen } from "lucide-react";
import { SettingsList } from "@/components/settings/settings-list";
import { SavedPhone, type SavedPin, type SavedResume } from "@/components/account/saved-phone";
import type { DiscoverRowItem } from "@/components/discover/discover-rows";
import type { SavedVerse } from "@/lib/saved-verses";
import { useSavedPosts, type SavedPostPage } from "@/components/account/saved-community-posts";

/** The data Saved shows: private pins, Discover saves, Bible saves and saved community posts; `more` links to the full saved view on Discover. */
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
  const posts = useSavedPosts(initialPosts);
  return <div className="min-w-0 space-y-5" data-saved-items="">
    <SavedPhone verses={verses} items={items} more={more} pins={pins} resume={resume} discoverOpen={discoverOpen} posts={posts} />
    {/* Desktop: the phone's ••• sheet is not there, so the notes keep their link. */}
    {notes && <div className="max-lg:hidden"><SettingsList groups={[{ id: "other", label: t("other"), rows: [{ id: "notes", kind: "link", icon: NotebookPen, label: t("notes"), href: "/account/notes" }] }]} /></div>}
  </div>;
}
