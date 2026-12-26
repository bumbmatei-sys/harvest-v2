import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { churchFollows, homeChurches } from "../db/schema";
import type { Service } from "../lib/ministry-profile";
import { message } from "../i18n/messages";
import { churchDirectoryListingEnabled } from "./church-directory";
import { publicCreatorPage } from "./creator-page";
import { AccessError } from "./permissions";
import { listPersonalServing } from "./personal-serving";
import { publicMinistryEvents } from "./public-events";
import { withTenant, withUser } from "./tenancy";

export type ChurchPageCard = {
  ministryId: string; name: string; listed: boolean; home: boolean; belongs: boolean; hasLogo: boolean; hasCover: boolean; timeZone: string;
  fields: Record<string, unknown>;
  locations: { name: string; address1: string; address2: string | null; city: string; region: string | null; postalCode: string | null; country: string; serviceTimes: string[]; services: Service[]; latitude: number | null; longitude: number | null }[];
};
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const image = (card: ChurchPageCard, field: "logo" | "cover") => `/api/public/ministries/${card.ministryId}/profile/images/${field}`;
const logo = (card: ChurchPageCard) => card.hasLogo ? image(card, "logo") : null;

async function card(db: Database, userId: string, tenant: string) {
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: ChurchPageCard | null }>(sql`select public.church_page(${tenant}::uuid) as v`));
  return row.v;
}

/** The address of a ministry's public page, when it has a published one. */
export async function ministryAddress(db: Database, tenantId: string): Promise<string | null> {
  const { rows } = await db.execute<{ handle: string | null }>(sql`select public.ministry_address(${tenantId}::uuid) as handle`);
  return rows[0].handle;
}

/** The person's home church for the Home button: its name and logo, or null when none is chosen (or the directory is closed). */
export async function homeChurch(db: Database, userId: string): Promise<{ id: string; name: string; logo: string | null } | null> {
  if (!churchDirectoryListingEnabled()) return null;
  const [row] = await withUser(db, userId, (tx) => tx.select({ tenantId: homeChurches.tenantId }).from(homeChurches).where(eq(homeChurches.userId, userId)));
  if (!row) return null;
  const church = await card(db, userId, row.tenantId);
  return church && { id: church.ministryId, name: church.name, logo: logo(church) };
}

/** Choose or change the home church. A church that is not listed and not the person's own answers like one that does not exist. */
export async function setHomeChurch(db: Database, userId: string, raw: unknown) {
  if (!churchDirectoryListingEnabled()) throw missing();
  const { tenantId } = z.strictObject({ tenantId: z.uuid() }).parse(raw);
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ ok: boolean }>(sql`select public.home_church_set(${tenantId}::uuid) as ok`));
  if (!row.ok) throw missing();
  return { homeChurch: await homeChurch(db, userId) };
}

export async function removeHomeChurch(db: Database, userId: string) {
  if (!churchDirectoryListingEnabled()) throw missing();
  await withUser(db, userId, (tx) => tx.delete(homeChurches).where(eq(homeChurches.userId, userId)));
  return { homeChurch: null };
}

/** This person's coming shifts there, and whether they may assign people. The page shows Serving only when one of them applies. */
async function serving(db: Database, userId: string, tenant: string) {
  const shifts = (await listPersonalServing(db, userId)).filter((item) => item.ministryId === tenant && item.status !== "recent" && !item.cancelledAt)
    .map(({ id, roleName, title, startsAt }) => ({ id, roleName, title, startsAt: startsAt.toISOString() }));
  const canAssign = await withTenant(db, userId, tenant, "volunteers:manage", async () => true).catch((error: unknown) => {
    if (error instanceof AccessError) return false;
    throw error;
  });
  return { shifts, canAssign };
}

/** Everything the church page shows: the church, what it made public (communities, courses and events) and whether Serving applies to this person. */
export async function churchPage(db: Database, userId: string, rawTenant: string) {
  const tenant = z.uuid().safeParse(rawTenant);
  if (!churchDirectoryListingEnabled() || !tenant.success) throw missing();
  const church = await card(db, userId, tenant.data);
  if (!church) throw missing();
  const nothing = <T>(value: T) => (error: unknown) => { if (error instanceof AccessError && error.status === 404) return value; throw error; };
  const listed = (type: "community" | "course") => publicCreatorPage(db, tenant.data, { type }).then((page) => page.items).catch(nothing([]));
  const [communities, courses, address] = await Promise.all([
    listed("community"),
    listed("course"),
    ministryAddress(db, tenant.data),
  ]);
  const events = address ? await publicMinistryEvents(db, address).catch(nothing([])) : [];
  const following = (await withUser(db, userId, (tx) => tx.select({ id: churchFollows.tenantId }).from(churchFollows).where(and(eq(churchFollows.userId, userId), eq(churchFollows.tenantId, tenant.data))))).length > 0;
  return { following, church: { ...church, logo: logo(church), cover: church.hasCover ? image(church, "cover") : null }, communities, courses, events, eventsHandle: events.length ? address : null, serving: await serving(db, userId, tenant.data) };
}
