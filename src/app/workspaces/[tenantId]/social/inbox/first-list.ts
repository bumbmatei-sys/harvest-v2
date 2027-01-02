import { getDb } from "@/db/client";
import { listInbox } from "@/server/social/inbox-read";
import { socialRouteDeps } from "@/server/social-publish-gate";
import type { InboxPage } from "@/lib/social/inbox";

/** The longest the page waits for the accounts to answer before it leaves the list to the browser, as before. */
const limit = 1_200;

/**
 * The list a person's Inbox opens with, sent in the page so it stands before the scripts have run. The same read, with the same rules, as the browser's
 * own (the route's); the browser reads it live again as soon as it can. Anything short of a whole answer in time is no list at all.
 */
export async function firstList(userId: string, tenantId: string): Promise<InboxPage | null> {
  const cut = AbortSignal.timeout(limit);
  try {
    const page = await listInbox(getDb(), userId, tenantId, { folder: "all" }, socialRouteDeps(), cut);
    // As the route sends it: dates are text.
    return cut.aborted ? null : JSON.parse(JSON.stringify(page)) as InboxPage;
  } catch {
    // The browser asks again and says what is wrong.
    return null;
  }
}
