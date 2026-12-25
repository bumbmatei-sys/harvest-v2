import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { campaigns, contacts, forms, formVersions, homePins } from "../db/schema";
import { message } from "../i18n/messages";
import { FORM_KIND } from "../lib/crm-forms";
import { homePinInput, maxHomePins, type HomePinKind } from "../lib/home-pins";
import { AccessError, type Permission } from "./permissions";
import { requireAccess, withTenant } from "./tenancy";

/**
 * Home pins (0318): each member's own, in one ministry (row security). A pin grants nothing: pinning and listing both read the record with the
 * person's current permission, and a record they may no longer read is left out of the list.
 */
const readPermission: Record<HomePinKind, Permission> = { person: "contacts:read", project: "campaigns:read", form: "crm:forms_manage" };
const keys = { person: "personId", project: "projectId", form: "formId" } as const;
export type HomePinned = { kind: HomePinKind; id: string; title: string };
const own = (tenant: string, user: string) => and(eq(homePins.tenantId, tenant), eq(homePins.userId, user));

async function titles(tx: Transaction, tenant: string, kind: HomePinKind, ids: string[]): Promise<{ id: string; title: string }[]> {
  if (kind === "person") return tx.select({ id: contacts.id, title: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenant), inArray(contacts.id, ids), isNull(contacts.erasedAt)));
  if (kind === "project") return tx.select({ id: campaigns.id, title: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenant), inArray(campaigns.id, ids)));
  // The forms list's own rule: a newsletter sign-up form or an ad's lead form has its own screen and is not offered here.
  return tx.select({ id: forms.id, title: forms.name }).from(forms).where(and(eq(forms.tenantId, tenant), inArray(forms.id, ids), isNull(forms.archivedAt),
    sql`exists (select 1 from ${formVersions} v where v.tenant_id = ${forms.tenantId} and v.form_id = ${forms.id} and v.status = 'draft'
      and v.definition->>'kind' = ${FORM_KIND} and v.definition->'newsletter' is null and v.definition->'ads' is null)`));
}

/** Runs a read the member may not be allowed: null then, so nothing is shown. */
async function permitted<T>(db: Database, user: string, workspace: string, kind: HomePinKind, run: (tx: Transaction, tenant: string) => Promise<T>): Promise<T | null> {
  try { return await withTenant(db, user, workspace, readPermission[kind], (tx, tenant) => run(tx, tenant)); }
  catch (error) { if (error instanceof AccessError) return null; throw error; }
}

/** How many of the person's pins they can see now, read in the caller's transaction (under its lock) with the same checks as the list. */
async function visiblePins(tx: Transaction, tenant: string, user: string, access: string): Promise<number> {
  const rows = await tx.select({ kind: homePins.kind, id: homePins.recordId }).from(homePins).where(own(tenant, user));
  let count = 0;
  for (const kind of new Set(rows.map((row) => row.kind))) {
    try { requireAccess(tenant, tenant, access, readPermission[kind]); }
    catch (error) { if (error instanceof AccessError) continue; throw error; }
    count += (await titles(tx, tenant, kind, rows.filter((row) => row.kind === kind).map((row) => row.id))).length;
  }
  return count;
}

export async function listHomePins(db: Database, user: string, workspace: string): Promise<HomePinned[]> {
  const id = z.uuid().parse(workspace);
  const rows = await withTenant(db, user, id, "workspace:read", (tx, tenant) => tx.select({ kind: homePins.kind, id: homePins.recordId }).from(homePins).where(own(tenant, user)).orderBy(desc(homePins.createdAt)));
  const found = new Map<string, string>();
  for (const kind of new Set(rows.map((row) => row.kind))) {
    const ids = rows.filter((row) => row.kind === kind).map((row) => row.id);
    for (const record of (await permitted(db, user, id, kind, (tx, tenant) => titles(tx, tenant, kind, ids))) ?? []) found.set(`${kind}:${record.id}`, record.title);
  }
  return rows.flatMap((row) => { const title = found.get(`${row.kind}:${row.id}`); return title === undefined ? [] : [{ kind: row.kind, id: row.id, title }]; });
}

export async function isHomePinned(db: Database, user: string, workspace: string, kind: HomePinKind, record: string): Promise<boolean> {
  return withTenant(db, user, z.uuid().parse(workspace), "workspace:read", async (tx, tenant) =>
    (await tx.select({ id: homePins.recordId }).from(homePins).where(and(own(tenant, user), eq(homePins.kind, kind), eq(homePins.recordId, record)))).length > 0);
}

export async function pinToHome(db: Database, user: string, workspace: string, body: unknown): Promise<void> {
  const { kind, id } = homePinInput.parse(body);
  const ministry = z.uuid().parse(workspace);
  await withTenant(db, user, ministry, readPermission[kind], async (tx, tenant, _role, access) => {
    if ((await titles(tx, tenant, kind, [id])).length === 0) throw new AccessError(404, message("Errors.checkTheSuppliedDetails"));
    // One pin at a time per person, so two cannot pass the limit together. Everything that is counted is read after the lock.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`home-pins:${tenant}:${user}`}, 0))`);
    const rows = await tx.select({ id: homePins.recordId }).from(homePins).where(own(tenant, user));
    if (rows.some((row) => row.id === id)) return;
    // Pins the person can no longer see (a lost right, an erased record) do not take one of the places; they are kept in case the right returns.
    if (rows.length >= maxHomePins && await visiblePins(tx, tenant, user, access) >= maxHomePins) throw new AccessError(409, message("Errors.homePinsFull"));
    await tx.insert(homePins).values({ tenantId: tenant, userId: user, kind, [keys[kind]]: id }).onConflictDoNothing();
  });
}

/** Unpinning needs only membership: a person may remove a pin of something they can no longer read. */
export async function unpinFromHome(db: Database, user: string, workspace: string, body: unknown): Promise<void> {
  const { kind, id } = homePinInput.parse(body);
  await withTenant(db, user, z.uuid().parse(workspace), "workspace:read", async (tx, tenant) => {
    await tx.delete(homePins).where(and(own(tenant, user), eq(homePins.kind, kind), eq(homePins.recordId, id)));
  });
}
