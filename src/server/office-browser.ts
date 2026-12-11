import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database, type Transaction } from "../db/client";
import { officeBookmarks, officeBrowserSettings } from "../db/schema";
import { message } from "../i18n/messages";
import { bookmarksPerPerson, createBookmarkInput, renameBookmarkInput, browserHost, type Bookmark, type BrowserState } from "../lib/office/browser";
import { errorResponse, verifiedUser, verifyOrigin } from "./http";
import { officeGateOpen } from "./office-gate";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

/**
 * Office browser (0232): the person's own bookmarks and the notice dismissal, per ministry. Harvest never fetches, proxies or stores a site; only the
 * address and title the person saves. Owners and admins (a collaborator with Office access) under the Office gate (never in production); everyone
 * else, another ministry and an unknown bookmark get the same neutral 404.
 */
const unavailable = () => new AccessError(404, message("Errors.workspaceUnavailable"));
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", Vary: "Cookie" };

async function withBrowser<T>(db: Database, actor: string, workspace: string, run: (tx: Transaction, tenant: string) => Promise<T>) {
  const tenant = z.uuid().safeParse(workspace);
  if (!tenant.success) throw unavailable();
  try {
    return await withTenant(db, actor, tenant.data, "office:browser", (tx, id) => run(tx, id));
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw unavailable();
    throw error;
  }
}

const view = (row: typeof officeBookmarks.$inferSelect): Bookmark => ({ id: row.id, title: row.title, url: row.url, position: row.position, createdAt: row.createdAt.toISOString() });
const own = (tenant: string, actor: string) => and(eq(officeBookmarks.tenantId, tenant), eq(officeBookmarks.userId, actor));

export async function browserState(db: Database, actor: string, workspace: string): Promise<BrowserState> {
  return withBrowser(db, actor, workspace, async (tx, tenant) => {
    const rows = await tx.select().from(officeBookmarks).where(own(tenant, actor)).orderBy(asc(officeBookmarks.position), asc(officeBookmarks.createdAt));
    const [settings] = await tx.select({ at: officeBrowserSettings.noticeDismissedAt }).from(officeBrowserSettings)
      .where(and(eq(officeBrowserSettings.tenantId, tenant), eq(officeBrowserSettings.userId, actor)));
    return { bookmarks: rows.map(view), noticeDismissed: Boolean(settings) };
  });
}

export async function addBookmark(db: Database, actor: string, workspace: string, body: unknown): Promise<Bookmark> {
  const input = createBookmarkInput.parse(body);
  return withBrowser(db, actor, workspace, async (tx, tenant) => {
    // The same per-person lock as the database limit, so the count and the next position are read once per person at a time.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`office_bookmarks:${tenant}:${actor}`}, 0))`);
    const [{ count, last }] = await tx.select({ count: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(${officeBookmarks.position}), -1)::int` })
      .from(officeBookmarks).where(own(tenant, actor));
    if (count >= bookmarksPerPerson) throw new AccessError(409, message("Errors.checkTheSuppliedDetails"), { reason: "bookmark_limit" });
    const title = (input.title ?? browserHost(input.url)).slice(0, 120);
    const [row] = await tx.insert(officeBookmarks).values({ tenantId: tenant, userId: actor, title, url: input.url, position: last + 1 }).returning();
    return view(row);
  });
}

export async function renameBookmark(db: Database, actor: string, workspace: string, id: string, body: unknown): Promise<Bookmark> {
  const input = renameBookmarkInput.parse(body), bookmark = z.uuid().safeParse(id);
  if (!bookmark.success) throw unavailable();
  return withBrowser(db, actor, workspace, async (tx, tenant) => {
    const [row] = await tx.update(officeBookmarks).set({ title: input.title }).where(and(own(tenant, actor), eq(officeBookmarks.id, bookmark.data))).returning();
    if (!row) throw unavailable();
    return view(row);
  });
}

export async function removeBookmark(db: Database, actor: string, workspace: string, id: string) {
  const bookmark = z.uuid().safeParse(id);
  if (!bookmark.success) throw unavailable();
  return withBrowser(db, actor, workspace, async (tx, tenant) => {
    const rows = await tx.delete(officeBookmarks).where(and(own(tenant, actor), eq(officeBookmarks.id, bookmark.data))).returning({ id: officeBookmarks.id });
    if (rows.length === 0) throw unavailable();
    return { removed: true };
  });
}

export async function dismissBrowserNotice(db: Database, actor: string, workspace: string) {
  return withBrowser(db, actor, workspace, async (tx, tenant) => {
    await tx.insert(officeBrowserSettings).values({ tenantId: tenant, userId: actor }).onConflictDoNothing();
    return { noticeDismissed: true };
  });
}

/** Signed-in JSON route of the Browser screen: 404 while the Office gate is closed, the same-origin check on writes, no caching. */
export function browserRoute<P>(handle: (args: { db: Database; user: string; params: P; body: unknown }) => Promise<unknown>, write: boolean) {
  return async (request: Request, context: { params: Promise<P> }) => {
    if (!officeGateOpen()) return new Response(null, { status: 404, headers });
    try {
      if (write) verifyOrigin(request);
      const user = await verifiedUser(request), params = await context.params;
      const text = write ? await request.text() : "";
      if (text.length > 8_192) throw new AccessError(413, message("Errors.checkTheSuppliedDetails"));
      const body: unknown = text ? JSON.parse(text) : undefined;
      return Response.json(await handle({ db: getDb(), user, params, body }), { headers });
    } catch (error) {
      const result = errorResponse(error);
      for (const [key, value] of Object.entries(headers)) result.headers.set(key, value);
      return result;
    }
  };
}
