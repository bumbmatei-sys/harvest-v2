import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import type { Service } from "../lib/ministry-profile";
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

export async function setChurchDirectoryOptIn(db: Database, user: string, rawTenant: string, input: unknown) {
  const tenant = z.uuid().parse(rawTenant);
  const { optedIn } = optInInput.parse(input);
  const { rows: [row] } = await withUser(db, user, tx => tx.execute<{ allowed: boolean }>(
    sql`select public.church_directory_opt_in(${tenant}::uuid, ${optedIn}) as allowed`,
  )).catch((error: { cause?: { constraint?: string } }) => {
    // 0300: an unlisted link-in-bio page is in no directory.
    if (error.cause?.constraint === "directory_page_unlisted") throw new AccessError(409, message("Errors.checkTheSuppliedDetails"), { reason: "page_unlisted" });
    throw error;
  });
  if (!row.allowed) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
  return { optedIn };
}

const latitude = z.number().min(-90).max(90), longitude = z.number().min(-180).max(180);
/** A map area. `west` greater than `east` means it crosses the date line. */
const area = z.strictObject({ west: longitude, south: latitude, east: longitude, north: latitude }).refine(box => box.south <= box.north);
const nearbyQuery = z.strictObject({
  point: z.strictObject({ latitude, longitude }).nullish(),
  radiusKm: z.number().positive().max(20_016).nullish(),
  area: area.nullish(),
  name: searchText.nullish(),
  after: z.strictObject({ km: z.number().min(0), id: z.uuid() }).nullish(),
}).refine(query => query.radiusKm != null ? query.point != null && query.area == null : query.area != null);
const mapQuery = z.strictObject({ area, name: searchText.nullish() });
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
    ${query.name ?? null}, ${query.after?.km ?? null}::float8, ${query.after?.id ?? null}::uuid) as items`);
  const page = row.items.slice(0, nearbyPageSize), last = page.at(-1);
  return {
    items: page.map(({ km, ...church }) => ({ ...church, distanceKm: query.point ? Math.round(km * 10) / 10 : null })),
    next: row.items.length > nearbyPageSize && last ? { km: last.km, id: last.ministryId } : null,
  };
}

export async function churchMapMarks(db: Database, input: unknown) {
  const { area: box, name } = mapQuery.parse(input);
  const { rows: [row] } = await db.execute<{ marks: ChurchMarks }>(
    sql`select public.church_directory_map(${box.west}::float8, ${box.south}::float8, ${box.east}::float8, ${box.north}::float8, ${name ?? null}) as marks`);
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
