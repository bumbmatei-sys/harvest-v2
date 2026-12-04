import "server-only";
import { after } from "next/server";
import { getDb } from "../db/client";
import { recordRecentItem, type RecentKind } from "./recent-items";

/**
 * Called by a detail page once it has shown the item: records the open for Home's "Recently opened" after the response is sent, so the page
 * never waits for it or fails because of it.
 */
export function noteRecentOpen(actor: string, tenantId: string, kind: RecentKind, itemId: string) {
  after(async () => {
    try { await recordRecentItem(getDb(), actor, tenantId, kind, itemId); } catch (error) { console.warn("recent item not recorded", kind, error instanceof Error ? error.message : "unknown"); }
  });
}
