import { shareBioLink } from "./public-ministry-address";
import { taglineOf, type PublicEvent, type PublicMinistryModel } from "../lib/public-ministry";
import type { BioView } from "../lib/link-in-bio";

type Location = { city: string; region: string | null; country: string; is_primary?: boolean; primary?: boolean };

const place = (l: Location | undefined) => l ? [l.city, l.region, l.country].filter(Boolean).join(", ") : null;

/** The page's view model from the published link-in-bio page, the public facts and the ministry's public events. */
export function ministryModel(view: BioView, handle: string, opts: { giveHref: string | null; events?: PublicEvent[]; signedIn?: boolean }): PublicMinistryModel {
  const description = typeof view.details?.description === "string" ? view.details.description : "";
  const locations = (view.details?.locations ?? []) as Location[];
  const primary = locations.find((l) => l.primary ?? l.is_primary) ?? locations[0];
  const base = `/@${encodeURIComponent(handle)}`;
  return {
    handle, name: view.name || view.ministryName, tagline: view.bio || taglineOf(description), about: description || view.bio,
    location: place(primary), logoUrl: view.hasPhoto ? `${base}/photo` : null, coverUrl: view.hasCover ? `${base}/banner` : null,
    shareUrl: shareBioLink(handle), giveHref: opts.giveHref, events: opts.events ?? [], signedIn: opts.signedIn ?? false,
  };
}
