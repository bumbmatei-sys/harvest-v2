import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { message } from "../i18n/messages";
import { ministerFilters, ministerReportInput, type MinisterListing } from "../lib/minister-search";
import { ministerDirectoryEnabled } from "./minister-profile";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

const pageSize = 20;
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));

/** Who is looking: a signed-in person, or a member acting for one ministry (checked here and again in the database). */
export type Viewer = { userId: string; tenantId?: string };

function as<T>(db: Database, viewer: Viewer, run: (tx: Transaction, tenant: string | null) => Promise<T>, permission: "contacts:read" | "contacts:write" = "contacts:read") {
  if (!ministerDirectoryEnabled()) throw missing();
  if (viewer.tenantId === undefined) return withUser(db, viewer.userId, (tx) => run(tx, null));
  const tenant = z.uuid().safeParse(viewer.tenantId);
  if (!tenant.success) throw missing();
  return withTenant(db, viewer.userId, tenant.data, permission, (tx, id) => run(tx, id));
}
const profileId = (raw: string) => { const id = z.uuid().safeParse(raw); if (!id.success) throw missing(); return id.data; };

export async function searchMinisters(db: Database, viewer: Viewer, raw: unknown) {
  const { after, afterName, ...filters } = ministerFilters.parse(raw);
  const rows = await as(db, viewer, async (tx, tenant) => (await tx.execute<{ items: MinisterListing[] | null }>(
    sql`select public.minister_search(${tenant}::uuid, ${JSON.stringify(filters)}::jsonb, ${afterName?.toLowerCase() ?? null}, ${after ?? null}::uuid) as items`)).rows[0].items);
  if (!rows) throw missing();
  const items = rows.slice(0, pageSize), last = items.at(-1);
  return { items, next: rows.length > pageSize && last ? { after: last.id, afterName: last.displayName } : null };
}

export async function directoryMinister(db: Database, viewer: Viewer, raw: string) {
  const id = profileId(raw);
  const found = await as(db, viewer, async (tx, tenant) => (await tx.execute<{ v: MinisterListing | null }>(sql`select public.minister_get(${tenant}::uuid, ${id}::uuid) as v`)).rows[0].v);
  if (!found) throw missing();
  return found;
}

export async function ministerPhoto(db: Database, viewer: Viewer, raw: string) {
  const id = profileId(raw);
  const row = await as(db, viewer, async (tx, tenant) => (await tx.execute<{ photo: Buffer; mime: string }>(sql`select * from public.minister_photo(${tenant}::uuid, ${id}::uuid)`)).rows[0]);
  if (!row) throw missing();
  return { bytes: row.photo, mime: row.mime };
}

export async function shortlistMinister(db: Database, viewer: Required<Viewer>, raw: string, body: unknown) {
  const id = profileId(raw), { shortlisted } = z.strictObject({ shortlisted: z.boolean() }).parse(body);
  const done = await as(db, viewer, async (tx, tenant) => (await tx.execute<{ ok: boolean }>(
    sql`select public.minister_shortlist_set(${tenant}::uuid, ${id}::uuid, ${shortlisted}) as ok`)).rows[0].ok, "contacts:write");
  if (!done) throw missing();
  return { shortlisted };
}

export async function reportMinister(db: Database, viewer: Viewer, raw: string, body: unknown) {
  const id = profileId(raw), { reason, note } = ministerReportInput.parse(body);
  const outcome = await as(db, viewer, async (tx, tenant) => (await tx.execute<{ v: string }>(
    sql`select public.minister_report(${tenant}::uuid, ${id}::uuid, ${reason}, ${note}) as v`)).rows[0].v);
  if (outcome === "limited") throw new AccessError(429, message("Errors.communityWriteLimited"));
  if (outcome !== "reported") throw missing();
  return { reported: true };
}
