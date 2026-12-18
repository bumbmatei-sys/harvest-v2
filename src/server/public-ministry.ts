import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { shareBioLink } from "./public-ministry-address";
import { taglineOf, type PublicEvent, type PublicMinistryModel } from "../lib/public-ministry";
import type { BioView } from "../lib/link-in-bio";

type Facts = { fields: Record<string, unknown>; locations: { city: string; region: string | null; country: string; is_primary?: boolean; primary?: boolean }[]; logo: boolean; cover: boolean };

/**
 * The ministry's public facts by handle (migration 0250's `ministry_bio_facts`: published page only, public-visibility fields only, never contacts).
 * Before that migration is applied the function does not exist; the page then simply has no facts.
 */
async function bioFacts(db: Database, handle: string): Promise<Facts | null> {
  try {
    const { rows: [row] } = await db.execute<{ facts: Facts | null }>(sql`select public.ministry_bio_facts(${handle}) as facts`);
    return row?.facts ?? null;
  } catch { return null; }
}

const place = (l: Facts["locations"][number] | undefined) => l ? [l.city, l.region, l.country].filter(Boolean).join(", ") : null;

/** The page's view model from the published link-in-bio page, the public facts and the ministry's public events. */
export async function ministryModel(db: Database, view: BioView, handle: string, opts: { giveHref: string | null; events?: PublicEvent[]; signedIn?: boolean }): Promise<PublicMinistryModel> {
  const facts = await bioFacts(db, handle);
  const description = typeof facts?.fields.description === "string" ? facts.fields.description : "";
  const primary = facts?.locations.find((l) => l.primary ?? l.is_primary) ?? facts?.locations[0];
  const base = `/l/${encodeURIComponent(handle)}`;
  return {
    handle, name: view.name || view.ministryName, tagline: view.bio || taglineOf(description), about: description || view.bio,
    location: place(primary), logoUrl: view.hasPhoto ? `${base}/photo` : null, coverUrl: view.hasCover ? `${base}/banner` : null,
    shareUrl: shareBioLink(handle), giveHref: opts.giveHref, events: opts.events ?? [], signedIn: opts.signedIn ?? false,
  };
}
