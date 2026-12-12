import { BookOpenCheck, Bookmark, Compass, NotebookPen, type LucideIcon } from "lucide-react";

/**
 * The personal Home's row of four quick-action tiles (Harvest Mobile M10; Eden 31's square tiles under the community tiles). Founder default,
 * 11 Dec 2026: the "quick-action bar" is this row, not the bottom tabs. Choosing and ordering them per person is M19 (it needs a saved layout), so
 * every person sees this fixed set. Each tile opens a page that exists today: the prototype's Prayer request and Messages have no personal page
 * yet, so Learning and Discover take their places.
 */
export type PersonalQuickAction = { id: "notes" | "saved" | "learning" | "discover"; label: "notes" | "saved" | "learning" | "discover"; icon: LucideIcon; href: string };
export const personalQuickActions: readonly PersonalQuickAction[] = [
  { id: "notes", label: "notes", icon: NotebookPen, href: "/account/notes" },
  { id: "saved", label: "saved", icon: Bookmark, href: "/discover?saved=1" },
  { id: "learning", label: "learning", icon: BookOpenCheck, href: "/account/learning" },
  { id: "discover", label: "discover", icon: Compass, href: "/discover" },
];

/** At most this many joined communities are read for the Home's notifications (one existing per-community read each). */
export const personalNoticeCommunities = 8;
/** Rows shown in each Home block before "See all". */
export const personalHomeRows = 3;

/** Newest first across communities; the first `limit` rows. */
export function latestNotices<T extends { createdAt: string }>(lists: readonly (readonly T[])[], limit: number): T[] {
  return lists.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit);
}
