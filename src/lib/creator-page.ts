import type { DiscoverCard } from "../server/discover/public";
import type { LandingPrice } from "./catalog-landing";
import type { BioNetwork, BioView } from "./link-in-bio";

// Pure shaping for the public creator page (/creators/{tenantId}): the server answer in, plain values for the screens out. No Node imports: client components use this file.
export const creatorTypes = ["community", "course", "product"] as const;
export type CreatorType = typeof creatorTypes[number];
export type CreatorTab = { id: "all" | CreatorType; count: number; href: string };

type RawLocation = { name?: string; address1?: string; address2?: string | null; city?: string; region?: string | null; postalCode?: string | null; country?: string;
  serviceTimes?: string[]; primary?: boolean; mapsHref?: string };
type RawProfile = { fields?: Record<string, unknown>; locations?: RawLocation[] } | null | undefined;
export type CreatorPlace = { key: string; name: string; label: string; serviceTimes: string[]; mapsHref: string };
export type CreatorProfileView = {
  name: string; logo: string | null; cover: string | null; line: string | null; description: string | null; tradition: string | null; website: string | null; email: string | null; phone: string | null;
  socials: { label: string; url: string }[]; serviceTimes: string[]; places: CreatorPlace[]; counts: Record<CreatorType, number>; hasAbout: boolean;
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "") : []);
const https = (value: unknown) => { const raw = text(value); if (!raw) return null; try { return new URL(raw).protocol === "https:" ? raw : null; } catch { return null; } };
export const creatorInitials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? "").join("").toUpperCase() || "·";

/** The page's values from the public answer: only https links, trimmed text, and a one-line address per place. */
export function creatorView(page: { name: string | null; profile?: RawProfile; counts: Record<CreatorType, number> }): CreatorProfileView {
  const fields = page.profile?.fields ?? {};
  const socials = (Array.isArray(fields.socialLinks) ? fields.socialLinks : []).flatMap((entry: unknown) => {
    const link = entry as { label?: unknown; url?: unknown }, label = text(link?.label), url = https(link?.url);
    return label && url ? [{ label, url }] : [];
  });
  const places = (page.profile?.locations ?? []).flatMap((place, index) => {
    const name = text(place.name), mapsHref = text(place.mapsHref);
    if (!name || !mapsHref) return [];
    const label = [place.address1, place.address2, place.city, place.region, place.postalCode, place.country].map(text).filter(Boolean).join(", ");
    return [{ key: `${index}-${name}`, name, label, serviceTimes: strings(place.serviceTimes), mapsHref }];
  });
  const view = {
    name: text(page.name) ?? "", logo: text(fields.logo), cover: text(fields.cover), line: text(fields.tradition), description: text(fields.description), tradition: text(fields.tradition),
    website: https(fields.website), email: text(fields.email), phone: text(fields.phone), socials, serviceTimes: strings(fields.serviceTimes), places, counts: page.counts,
  };
  return { ...view, hasAbout: Boolean(view.description || view.tradition || view.serviceTimes.length || places.length || socials.length) };
}

/** The tabs: All, then each type that has anything. The href holds the tab (the address is the state). */
export function creatorTabs(counts: Record<CreatorType, number>, tenant: string): CreatorTab[] {
  const base = `/creators/${tenant}`, total = creatorTypes.reduce((sum, type) => sum + counts[type], 0);
  return [{ id: "all", count: total, href: base }, ...creatorTypes.filter((type) => counts[type] > 0).map((type) => ({ id: type, count: counts[type], href: `${base}?type=${type}` }))];
}

const networkHosts: [BioNetwork, RegExp][] = [["instagram", /(^|\.)instagram\.com$/], ["facebook", /(^|\.)facebook\.com$|(^|\.)fb\.com$/], ["youtube", /(^|\.)youtube\.com$|(^|\.)youtu\.be$/],
  ["x", /(^|\.)x\.com$|(^|\.)twitter\.com$/], ["tiktok", /(^|\.)tiktok\.com$/], ["linkedin", /(^|\.)linkedin\.com$/], ["threads", /(^|\.)threads\.(net|com)$/], ["whatsapp", /(^|\.)wa\.me$|(^|\.)whatsapp\.com$/]];
export const networkOf = (url: string): BioNetwork => { try { const host = new URL(url).hostname; return networkHosts.find(([, pattern]) => pattern.test(host))?.[0] ?? "website"; } catch { return "website"; } };

/** The values the link in bio header (BioHeader) draws for a creator page: the website and the published links as one row of icons, one per network. */
export function creatorBioView(view: CreatorProfileView): BioView {
  const seen = new Set<BioNetwork>(), socials: BioView["socials"] = [];
  for (const url of [view.website, ...view.socials.map((link) => link.url)]) {
    if (!url) continue;
    const network = networkOf(url);
    if (!seen.has(network)) { seen.add(network); socials.push({ network, url }); }
  }
  return { handle: "", ministryName: view.name, name: view.name, bio: view.line ?? "", tabs: [], layout: "single", showCover: true, photoAlign: "center", iconStyle: "outline",
    hasPhoto: view.logo !== null, hasCover: view.cover !== null, scheme: "auto", buttons: "filled", brandTheme: null, socials };
}

/** One course or product as the author page's server read returns it (the public catalogue directory row). */
export type AuthorItem = { id: string; kind: "course" | "download"; slug: string; title: string; summary: string; price: LandingPrice | null; paid: boolean; priceLabel: string;
  coverHref: string | null; author: { id: string; name: string } | null };
/** The public author page (/creators/{tenantId}/authors/{authorId}), below its ministry's creator page. */
export const authorPath = (tenant: string, author: string) => `/creators/${encodeURIComponent(tenant)}/authors/${encodeURIComponent(author)}`;
/** The author page's items as the creator page's cards: the same Discover card fields, with the author as the card's host line. */
export function authorCards(items: AuthorItem[], authorName: string): DiscoverCard[] {
  return items.map((item) => ({ type: item.kind === "course" ? "course" : "product", id: item.id, slug: item.slug, name: item.title, summary: item.summary || null, hostName: authorName,
    category: null, language: null, audience: null, free: !item.paid, pricing: item.priceLabel, admission: null, updatedAt: "",
    priceCents: item.paid ? item.price?.cents ?? null : 0, currency: item.paid ? item.price?.currency ?? null : null, coverUrl: item.coverHref }));
}
