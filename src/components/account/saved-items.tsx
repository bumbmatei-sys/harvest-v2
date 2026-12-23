/** Saved (FA-4): one screen at every width (SavedPhone). Reuse only, no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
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
  const posts = useSavedPosts(initialPosts);
  return <div className="min-w-0" data-saved-items="">
    <SavedPhone verses={verses} items={items} more={more} pins={pins} resume={resume} discoverOpen={discoverOpen} posts={posts} notes={notes} />
  </div>;
}
