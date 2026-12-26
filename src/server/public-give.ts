import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { handleProblem } from "../lib/link-in-bio";
import { givePageEnabled } from "./give-page-mode";
import { ministryGivingMethods } from "./ways-to-give";
import type { GivingPublicMethod } from "../lib/ways-to-give";

/** A published fundraising page of the ministry, as the "Direct my gift to" choice. `currency` is known only when the owner shows the amount on that page. */
export type PublicGiveFund = { slug: string; title: string; description: string | null; currency: string | null };
export type PublicGiveData = { funds: PublicGiveFund[]; methods: GivingPublicMethod[] };

/**
 * What the public Give flow shows for a published link-in-bio page: its published fundraising pages and its enabled ways to give. Nothing is sent or recorded and
 * no payment is taken here; the visitor completes a gift through the ministry's own details. A missing, unpublished or switched-off ministry has neither.
 */
export async function publicGiveData(db: Database, handle: string, env: Record<string, string | undefined> = process.env): Promise<PublicGiveData> {
  if (handleProblem(handle) !== null) return { funds: [], methods: [] };
  const methods = await ministryGivingMethods(db, handle, env);
  if (!givePageEnabled(env)) return { funds: [], methods };
  const { rows: [row] } = await db.execute<{ pages: PublicGiveFund[] | null }>(sql`select public.ministry_public_give_pages(${handle}) as pages`);
  return { funds: (row?.pages ?? []).map(({ slug, title, description, currency }) => ({ slug, title, description, currency })), methods };
}
