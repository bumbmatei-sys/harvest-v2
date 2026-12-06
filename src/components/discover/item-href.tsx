"use client";
import { createContext, useContext } from "react";
import { publicHref } from "@/lib/discover-ui";
import type { DiscoverType } from "@/lib/discover-taxonomy";

/**
 * Where a Discover listing opens. On the public pages it is the item's public page; inside the ministry app (founder, 6 Dec 2026) courses and products
 * open under the ministry's Discover (`/workspaces/:id/discover/courses/:slug`), so the ministry sidebar stays. Communities keep their own shell.
 */
const ItemBase = createContext<string | null>(null);
export function DiscoverItemBase({ base, children }: { base: string | null; children: React.ReactNode }) {
  return <ItemBase.Provider value={base}>{children}</ItemBase.Provider>;
}
export function useListingHref() {
  const base = useContext(ItemBase);
  return (card: { type: DiscoverType; slug: string }) => base && card.type !== "community" ? `${base}/${card.type === "course" ? "courses" : "products"}/${card.slug}` : publicHref(card);
}
