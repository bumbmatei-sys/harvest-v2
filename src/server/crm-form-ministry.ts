import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { lookupPublicBio } from "./link-in-bio";

export type FormMinistry = { handle: string; kind: string | null; city: string | null; logo: boolean };

/**
 * The ministry's public page behind a hosted form, or null. The database answers only for a served form whose ministry has a published, listed page
 * (0341). City and logo are read from that page as a visitor gets it, so nothing the page does not show can come through.
 */
export async function crmFormMinistry(db: Database, slug: string, env: Record<string, string | undefined> = process.env): Promise<FormMinistry | null> {
  const { rows: [row] } = await db.execute<{ result: { handle: string; kind: string | null } | null }>(sql`select public.crm_form_public_ministry(${slug}) as result`);
  if (!row?.result) return null;
  const view = await lookupPublicBio(db, row.result.handle, env);
  if (!view) return null;
  // The city shows only where the page shows an address: a visible places block that names it.
  const places = view.tabs.flatMap((tab) => tab.blocks).flatMap((block) => block.type === "locations" ? block.places : []);
  const locations = (view.details?.locations ?? []) as { city?: string; primary?: boolean; is_primary?: boolean }[];
  const city = [...locations].sort((a, b) => Number(Boolean(b.primary ?? b.is_primary)) - Number(Boolean(a.primary ?? a.is_primary)))
    .map((location) => location.city?.trim()).find((name) => name && places.some((place) => place.address.includes(name))) ?? null;
  return { handle: row.result.handle, kind: row.result.kind, city, logo: view.hasPhoto };
}
