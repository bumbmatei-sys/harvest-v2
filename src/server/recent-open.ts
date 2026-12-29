import "server-only";
import { after } from "next/server";
import { getDb } from "../db/client";
import { keepAfterPage } from "./after-page";
import { recordRecentItem, type RecentKind } from "./recent-items";

function sqlState(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string" && /^[0-9A-Z]{5}$/.test(error.code)) return error.code;
  return "cause" in error ? sqlState(error.cause) : undefined;
}

/**
 * Called by a detail page once it has shown the item: records the open for Home's "Recently opened" after the response is sent, so the page
 * never waits for it or fails because of it. On Workers it runs at the end of the page request, while the request's database scope is still
 * open (`keepAfterPage`); on Node, through `after()`.
 */
export function noteRecentOpen(actor: string, tenantId: string, kind: RecentKind, itemId: string) {
  const record = async () => {
    try { await recordRecentItem(getDb(), actor, tenantId, kind, itemId); } catch (error) { console.warn("recent_item_not_recorded", { code: sqlState(error) ?? "none" }); }
  };
  if (!keepAfterPage(record)) after(record);
}
