import { z } from "zod";

/**
 * The one notifications list (founder, 23 Dec 2026): every in-app notice of a context, from the tables that already hold them. `source` says which
 * table a row comes from, so marking it read goes back to that table's own rule.
 */
export const feedSources = ["task", "giving", "roster", "ownership", "doc", "social", "referral", "community", "event", "file", "booking", "plan", "automation"] as const;
export type FeedSource = typeof feedSources[number];
export type FeedItem = {
  /** A task made by an automatic step: no person assigned it. */
  automatic?: boolean;
  source: FeedSource; id: string; kind: string;
  /** What the notice is about (a task, team, shift, document or community), as its reader may see it; null when the words alone say it. */
  subject: string | null; actorName: string | null; createdAt: string; unread: boolean; href: string;
};
export const feedLimit = 100;
export const feedReadInput = z.union([
  z.strictObject({ all: z.literal(true) }),
  z.strictObject({ source: z.enum(feedSources), id: z.string().min(1).max(128) }),
]);
export const newestFirst = (items: readonly FeedItem[]): FeedItem[] => items.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, feedLimit);
