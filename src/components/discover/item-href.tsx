"use client";
import { createContext, useContext } from "react";
import { publicHref } from "@/lib/discover-ui";
import type { DiscoverType } from "@/lib/discover-taxonomy";

/**
 * Where a Discover listing opens. On the public pages it is the item's public page; inside the ministry app (founder, 6 Dec 2026) courses and products
 * open under the ministry's Discover (`/workspaces/:id/discover/courses/:slug`), so the ministry sidebar stays. Communities open there too
 * (`.../discover/communities/:slug`): in the ministry shell on the desktop, in their own shell on phones.
 */
const ItemBase = createContext<string | null>(null);
export function DiscoverItemBase({ base, children }: { base: string | null; children: React.ReactNode }) {
  return <ItemBase.Provider value={base}>{children}</ItemBase.Provider>;
}
export function useListingHref() {
  const base = useContext(ItemBase);
  return (card: { type: DiscoverType; slug: string }) => base ? `${base}/${card.type === "community" ? "communities" : card.type === "course" ? "courses" : "products"}/${card.slug}` : publicHref(card);
}
