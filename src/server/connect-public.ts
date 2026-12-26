import "server-only";
import { cache } from "react";
import { getDb } from "../db/client";
import { resolveFromLocales, locales } from "../i18n/locale";
import { campaignLanding, getPublicLanding, type LandingMinistry, type LandingView } from "../lib/connect-public";
import { normalizeShortCode, publicCodePattern } from "../lib/connect-links";
import { recordSyntheticScan } from "./connect-scan";
import { resolveLandingMinistry, resolvePublishedLanding } from "./connect-landing";
import { lookupPublicBio } from "./link-in-bio";
import { linkInBioEnabled } from "./link-in-bio-mode";
import { ministryModel } from "./public-ministry";
import { communitiesEnabled } from "./communities-mode";

/** As at the top of the ministry's public article: its published page's name, logo and link, else its name alone. */
async function landingMinistry(kind: "qr" | "short", code: string): Promise<LandingMinistry | undefined> {
  const found = await resolveLandingMinistry(getDb(), kind, code);
  if (!found) return undefined;
  // The lookup, not the page's own loader: scanning a code is not a visit of the link page and must not count as one.
  const bio = found.handle && linkInBioEnabled() ? await lookupPublicBio(getDb(), found.handle) : null;
  if (!bio || !found.handle) return { name: found.name, logoUrl: null };
  const page = ministryModel(bio, found.handle, { giveHref: null });
  return { name: page.name, logoUrl: page.logoUrl, href: `/@${encodeURIComponent(page.handle)}` };
}

// HC-03 + HC-04: the public landing boundary. The static HC-04 preview resolves first; any other
// well-formed code goes to the constrained DB resolver. React's cache() dedupes the page and its
// metadata within ONE request only; nothing is cached across requests, so disabling, expiring,
// rotating or archiving a link takes effect on the next request.
export const findLandingByPublicCode = cache(async (code: string): Promise<LandingView | undefined> => {
  const preview = getPublicLanding(code);
  if (preview) return preview;
  if (!publicCodePattern.test(code)) return undefined;
  const row = await resolvePublishedLanding(getDb(), "qr", code);
  if (row) await recordSyntheticScan(getDb(), "qr", code);
  // Stored locales pass through the same resolver as browser languages (supported or English).
  return row ? campaignLanding(resolveFromLocales(row.locale, null, null, locales, "en"), row.title, row.definition, communitiesEnabled() ? row.community : undefined, await landingMinistry("qr", code)) : undefined;
});

export const findLandingByShortCode = cache(async (input: string): Promise<LandingView | undefined> => {
  const code = normalizeShortCode(input);
  if (!code) return undefined;
  const row = await resolvePublishedLanding(getDb(), "short", code);
  if (row) await recordSyntheticScan(getDb(), "short", code);
  return row ? campaignLanding(resolveFromLocales(row.locale, null, null, locales, "en"), row.title, row.definition, communitiesEnabled() ? row.community : undefined, await landingMinistry("short", code)) : undefined;
});
