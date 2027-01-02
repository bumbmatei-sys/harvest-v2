import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { accessibilityOptions, churchLanguages, denominations, type Service } from "../lib/ministry-profile";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";
import { screensOpen } from "./staging-screens";

const searchText = z.string().trim().max(120).transform(value => value || null);
const listingQuery = z.object({ name: searchText.nullable(), cityRegion: searchText.nullable(), after: z.uuid().nullable() });
const optInInput = z.object({ optedIn: z.boolean() }).strict();

/**
 * The public directory search and the Harvest staff verification routes stay off in production until the founder decides the
 * open listing rules (re-checking after changes, churches only or every audience). Development and tests have them on.
 */
export function churchDirectoryListingEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && env.VERCEL_ENV !== "production" && env.HARVEST_ENV !== "production";
}
const pageSize = 50;

type Entry = {
  ministryId: string;
  name: string;
  fields: Record<string, unknown>;
  locations: Array<{ name: string; city: string; region: string | null; country: string; serviceTimes: string[]; services?: Service[] }>;
};

export async function searchChurchDirectory(db: Database, input: unknown) {
  const { name, cityRegion, after } = listingQuery.parse(input);
  const { rows: [row] } = await db.execute<{ items: Entry[] }>(
    sql`select public.church_directory_search(${name}, ${cityRegion}, ${after}::uuid) as items`,
  );
  const items = row.items.slice(0, pageSize);
  return { items, next: row.items.length > pageSize ? items.at(-1)?.ministryId ?? null : null };
}

/** 0286: an unlisted page is in no directory, whether the church opts in or claims its listing. */
function refuseUnlisted(error: unknown): never {
  if ((error as { cause?: { constraint?: string } }).cause?.constraint === "directory_page_unlisted") throw new AccessError(409, message("Errors.pageUnlisted"), { reason: "page_unlisted" });
  throw error;
}

export async function setChurchDirectoryOptIn(db: Database, user: string, rawTenant: string, input: unknown) {
  const tenant = z.uuid().parse(rawTenant);
  const { optedIn } = optInInput.parse(input);
  const { rows: [row] } = await withUser(db, user, tx => tx.execute<{ allowed: boolean }>(
    sql`select public.church_directory_opt_in(${tenant}::uuid, ${optedIn}) as allowed`,
  )).catch(refuseUnlisted);
  if (!row.allowed) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
  return { optedIn };
}

// U06-01: the owner claims the listing, confirms it stays current, and anyone signed in may report one (migration 0288).
export const listingClaim = z.strictObject({
  method: z.enum(["website", "contact", "manual"]).default("manual"),
  evidence: z.string().trim().max(200).default(""),
  // A church confirms that its meeting places are public venues (the database insists). Another ministry names each place to show instead.
  publicVenues: z.boolean(),
  // Another ministry's places, confirmed one by one: only these are shown, and one made public later is not until it is named too.
  places: z.array(z.uuid()).max(50).default([]),
  // Another ministry's own choice of what to say about where it is; every part may stay empty. Never filled in for it.
  area: z.strictObject({ city: z.string().trim().max(80).default(""), region: z.string().trim().max(80).default(""),
    country: z.string().trim().regex(/^([A-Za-z]{2})?$/).default("") }).optional(),
}).refine(claim => claim.method === "manual" || claim.evidence !== "", { path: ["evidence"] });
export const listingReportKinds = ["wrong_details", "closed", "moved", "duplicate", "not_a_church", "private_place"] as const;
// What a report may say. "Not a ministry" is for ministry listings, which have no public screen yet.
const listingReport = z.strictObject({ kind: z.enum([...listingReportKinds, "not_a_ministry"]), detail: z.string().trim().max(500).default("") });

export type ChurchListing = {
  state: "off" | "pending" | "listed" | "due" | "expired" | "rejected" | "suspended";
  optedIn: boolean; publicVenues: boolean; published: boolean; changePending: boolean; method?: "website" | "contact" | "manual" | null; evidence?: string | null;
  verifiedAt?: string | null; expiresAt?: string | null; hiddenAt?: string | null; reason?: string | null;
  kind?: ListingKind | null;
  /** Ministry listings only: the chosen area, exactly what the directory gives out (null until the page is published), and each public place with whether it is shown. */
  area?: ListingArea; public?: MinistryCard | null; places?: { id: string; name: string; city: string; shown: boolean; /** Confirmed, and not yet approved on a listing that is already shown. */ waiting: boolean; /** Was confirmed, then moved or changed: to be confirmed again. */ again?: boolean }[];
};
export const ministryKinds = ["ministry_nonprofit", "evangelist_missionary"] as const;
export type ListingKind = "church" | typeof ministryKinds[number];
export type ListingArea = { city?: string; region?: string; country?: string };
export type MinistryCard = {
  ministryId: string; kind: typeof ministryKinds[number]; name: string; fields: Record<string, unknown>; area: ListingArea;
  locations: Array<{ name: string; city: string; region: string | null; country: string; latitude: number | null; longitude: number | null }>;
};

type Claim = z.infer<typeof listingClaim>;
async function ownerListing(db: Database, user: string, rawTenant: string, action: "read" | "claim" | "confirm" | "preview", claim?: Pick<Claim, "area" | "publicVenues" | "places"> & Partial<Claim>) {
  const tenant = z.uuid().safeParse(rawTenant);
  if (tenant.success) {
    const { rows: [row] } = await withUser(db, user, tx => tx.execute<{ listing: ChurchListing | { refused: "kind" | "venue" } | null }>(
      sql`select public.church_listing_owner(${tenant.data}::uuid, ${action}, ${claim?.method ?? null}, ${claim?.evidence ?? null},
        ${claim?.area ? JSON.stringify(claim.area) : null}::jsonb, ${claim?.publicVenues ?? true}, ${`{${(claim?.places ?? []).join(",")}}`}::uuid[]) as listing`));
    if (row.listing && "refused" in row.listing) {
      if (row.listing.refused === "venue") throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    } else if (row.listing) return row.listing;
  }
  throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
}
export const readChurchListing = (db: Database, user: string, tenant: string) => ownerListing(db, user, tenant, "read");
export const confirmChurchListing = (db: Database, user: string, tenant: string) => ownerListing(db, user, tenant, "confirm");
export async function claimChurchListing(db: Database, user: string, tenant: string, input: unknown) {
  const listing = await ownerListing(db, user, tenant, "claim", listingClaim.parse(input)).catch(refuseUnlisted);
  if (!listing.published) throw new AccessError(409, message("ChurchListing.publishFirst"));
  return listing;
}
const listingPreview = z.strictObject({ publicVenues: z.boolean(), places: listingClaim.shape.places, area: listingClaim.shape.area });
/** What a ministry listing would make public with this choice, before anything is saved. */
export async function previewMinistryListing(db: Database, user: string, tenant: string, input: unknown) {
  return (await ownerListing(db, user, tenant, "preview", listingPreview.parse(input))).public ?? null;
}

const ministryQuery = z.strictObject({ kind: z.enum(ministryKinds).nullish(), name: searchText.nullish(), place: searchText.nullish(), after: z.uuid().nullish() });
/** Listed ministries that are not churches, by name and by a place they made public. One that gave no place is found by no place. */
export async function searchMinistryDirectory(db: Database, input: unknown) {
  const { kind, name, place, after } = ministryQuery.parse(input);
  const { rows: [row] } = await db.execute<{ items: MinistryCard[] }>(
    sql`select public.ministry_directory_search(${kind ?? null}, ${name ?? null}, ${place ?? null}, ${after ?? null}::uuid) as items`);
  const items = row.items.slice(0, pageSize);
  return { items, next: row.items.length > pageSize ? items.at(-1)?.ministryId ?? null : null };
}
export async function directoryMinistry(db: Database, rawTenant: string) {
  const id = z.uuid().safeParse(rawTenant);
  if (id.success) {
    const { rows: [row] } = await db.execute<{ ministry: MinistryCard | null }>(sql`select public.ministry_directory_get(${id.data}::uuid) as ministry`);
    if (row.ministry) return row.ministry;
  }
  throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
}

export async function reportChurchListing(db: Database, user: string, rawTenant: string, input: unknown) {
  const tenant = z.uuid().safeParse(rawTenant), { kind, detail } = listingReport.parse(input);
  if (tenant.success) {
    const { rows: [row] } = await withUser(db, user, tx => tx.execute<{ result: string }>(
      sql`select public.church_listing_report(${tenant.data}::uuid, ${kind}, ${detail}) as result`));
    if (row.result === "ok") return { reported: true };
    if (row.result === "limit") throw new AccessError(429, message("Intake.limited"));
  }
  throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
}

const latitude = z.number().min(-90).max(90), longitude = z.number().min(-180).max(180);
/** A map area. `west` greater than `east` means it crosses the date line. */
const area = z.strictObject({ west: longitude, south: latitude, east: longitude, north: latitude }).refine(box => box.south <= box.north);
/** Closed lists only: a denomination from the list churches choose from, and the day a service is held (1 Monday to 7 Sunday). */
const narrowing = { denomination: z.enum(denominations).nullish(), serviceDay: z.number().int().min(1).max(7).nullish(),
  language: churchLanguages.nullish(), accessibility: z.array(z.enum(accessibilityOptions)).min(1).max(accessibilityOptions.length).nullish() };
const access = (chosen: readonly string[] | null | undefined) => chosen ? JSON.stringify(chosen) : null;
const nearbyQuery = z.strictObject({
  ...narrowing,
  point: z.strictObject({ latitude, longitude }).nullish(),
  radiusKm: z.number().positive().max(20_016).nullish(),
  area: area.nullish(),
  name: searchText.nullish(),
  after: z.strictObject({ km: z.number().min(0), id: z.uuid() }).nullish(),
}).refine(query => query.radiusKm != null ? query.point != null && query.area == null : query.area != null);
const mapQuery = z.strictObject({ area, name: searchText.nullish(), ...narrowing });
const nearbyPageSize = 20;

type Venue = Entry["locations"][number] & { latitude: number | null; longitude: number | null };
export type ChurchCard = Omit<Entry, "locations"> & { locations: Venue[] };
export type ChurchMarks = {
  points: { ministryId: string; name: string; venue: string; latitude: number; longitude: number }[];
  clusters: { count: number; latitude: number; longitude: number }[];
};

/** The middle of an area, across the date line too: where results are ordered from when the visitor gave no position. */
function middle({ west, south, east, north }: z.infer<typeof area>) {
  const center = (west + (west <= east ? east : east + 360)) / 2;
  return { latitude: (south + north) / 2, longitude: center > 180 ? center - 360 : center };
}

/**
 * Churches nearest first, within a radius of the visitor's point or inside a map area. The point is used for this one query: it is not stored or
 * logged. `distanceKm` is the straight line to the nearest venue, and only when the visitor gave a point. Churches with no pin are not in it.
 */
export async function nearbyChurches(db: Database, input: unknown) {
  const query = nearbyQuery.parse(input);
  const from = query.point ?? middle(query.area!);
  const box = query.area;
  const { rows: [row] } = await db.execute<{ items: (ChurchCard & { km: number })[] }>(sql`select public.church_directory_nearby(
    ${from.latitude}::float8, ${from.longitude}::float8, ${query.radiusKm ?? null}::float8,
    ${box?.west ?? null}::float8, ${box?.south ?? null}::float8, ${box?.east ?? null}::float8, ${box?.north ?? null}::float8,
    ${query.name ?? null}, ${query.after?.km ?? null}::float8, ${query.after?.id ?? null}::uuid, ${query.denomination ?? null}, ${query.serviceDay ?? null}::integer, ${query.language ?? null}, ${access(query.accessibility)}::jsonb) as items`);
  const page = row.items.slice(0, nearbyPageSize), last = page.at(-1);
  return {
    items: page.map(({ km, ...church }) => ({ ...church, distanceKm: query.point ? Math.round(km * 10) / 10 : null })),
    next: row.items.length > nearbyPageSize && last ? { km: last.km, id: last.ministryId } : null,
  };
}

export async function churchMapMarks(db: Database, input: unknown) {
  const { area: box, name, denomination, serviceDay, language, accessibility } = mapQuery.parse(input);
  const { rows: [row] } = await db.execute<{ marks: ChurchMarks }>(
    sql`select public.church_directory_map(${box.west}::float8, ${box.south}::float8, ${box.east}::float8, ${box.north}::float8, ${name ?? null}, ${denomination ?? null}, ${serviceDay ?? null}::integer, ${language ?? null}, ${access(accessibility)}::jsonb) as marks`);
  return row.marks;
}

/** One listed church. A church that is not listed answers exactly like one that does not exist. */
export async function directoryChurch(db: Database, rawTenant: string) {
  const id = z.uuid().safeParse(rawTenant);
  if (id.success) {
    const { rows: [row] } = await db.execute<{ church: ChurchCard | null }>(sql`select public.church_directory_get(${id.data}::uuid) as church`);
    if (row.church) return row.church;
  }
  throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
}
