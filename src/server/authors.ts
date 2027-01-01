import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { blogPosts, catalogItems, users, workspaceAuthors, workspaceMembers, workspaces } from "../db/schema";
import { message } from "../i18n/messages";
import { blogEnabled } from "./blog-mode";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";

/** The roles whose yes the ministry can use: a person with another role keeps their choice, but is not shown or chosen. */
const authorRoles = ["owner", "admin"];
/** The address of a picture Harvest holds (it carries the picture's version); anything else is not shown. */
const ownPhoto = (image: string | null | undefined) => image?.startsWith("/api/account/photo/") ? image : null;
const isAuthor = and(eq(workspaceMembers.tenantId, workspaceAuthors.tenantId), eq(workspaceMembers.userId, workspaceAuthors.userId), inArray(workspaceMembers.roleId, authorRoles));

/** Who a course or product can show as its author. Being shown is each person's own choice (off by default); staff only choose among those. */
export type AuthorChoices = { chosen: string | null; own: { userId: string; name: string; /** Their picture's own address, which changes with the picture. */ image: string | null; shown: boolean; line: string; /** Their role can be shown; others are not offered the switch. */ eligible: boolean }; authors: { userId: string; name: string; image: string | null; line: string }[] };
export type PublicAuthor = { name: string; line: string | null; bio: string | null; photo: string | null };

/** Either part alone: saving the line never carries an older answer to "Show me" along. */
const ownInput = z.object({ shown: z.boolean().optional(), line: z.string().trim().max(60).optional() }).strict();
const changeInput = z.object({ authorUserId: z.string().min(1).max(200).nullable().optional(), own: ownInput.optional() }).strict();
const notFound = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
function open(tenant: string, item: string) {
  if (!freeCatalogEnabled() || !z.uuid().safeParse(tenant).success || !z.uuid().safeParse(item).success) throw notFound();
}

export async function getItemAuthor(db: Database, user: string, tenant: string, item: string): Promise<AuthorChoices> {
  open(tenant, item);
  return withTenant(db, user, tenant, "catalog:manage", async (tx, scope) => {
    const [found] = await tx.select({ chosen: catalogItems.authorUserId }).from(catalogItems).where(and(eq(catalogItems.tenantId, scope), eq(catalogItems.id, item)));
    if (!found) throw notFound();
    const [me] = await tx.select({ name: users.name, image: users.image }).from(users).where(eq(users.id, user));
    const rows = await tx.select({ userId: workspaceAuthors.userId, name: users.name, image: users.image, shown: workspaceAuthors.shown, line: workspaceAuthors.line }).from(workspaceAuthors)
      .innerJoin(users, eq(users.id, workspaceAuthors.userId)).innerJoin(workspaceMembers, isAuthor).where(eq(workspaceAuthors.tenantId, scope)).orderBy(asc(users.name), asc(users.id));
    const mine = rows.find((row) => row.userId === user);
    const [role] = await tx.select({ id: workspaceMembers.roleId }).from(workspaceMembers).where(and(eq(workspaceMembers.tenantId, scope), eq(workspaceMembers.userId, user)));
    const authors = rows.filter((row) => row.shown && row.name.trim()).map((row) => ({ userId: row.userId, name: row.name, image: ownPhoto(row.image), line: row.line ?? "" }));
    return { chosen: authors.some((row) => row.userId === found.chosen) ? found.chosen : null,
      own: { userId: user, name: me?.name ?? "", image: ownPhoto(me?.image), shown: mine?.shown ?? false, line: mine?.line ?? "", eligible: authorRoles.includes(role?.id ?? "") }, authors };
  });
}

/** The person's own switch and line, and which author this course or product shows. Choosing someone who is not shown is refused. */
export async function setItemAuthor(db: Database, user: string, tenant: string, item: string, raw: unknown): Promise<AuthorChoices> {
  open(tenant, item);
  const input = changeInput.parse(raw);
  await withTenant(db, user, tenant, "catalog:manage", async (tx, scope) => {
    if (input.own) {
      const { shown, line } = input.own;
      const values = { ...(shown === undefined ? {} : { shown }), ...(line === undefined ? {} : { line: line || null }), updatedAt: new Date() };
      // Update first: only these columns are writable, and a row is created only the first time.
      const updated = await tx.update(workspaceAuthors).set(values).where(and(eq(workspaceAuthors.tenantId, scope), eq(workspaceAuthors.userId, user))).returning({ userId: workspaceAuthors.userId });
      if (!updated.length && shown !== undefined) await tx.execute(sql`insert into workspace_authors (tenant_id, user_id, shown, line) values (${scope}, ${user}, ${shown}, ${line || null}) on conflict (tenant_id, user_id) do nothing`);
    }
    if (input.authorUserId !== undefined) {
      if (input.authorUserId !== null) {
        const [shown] = await tx.select({ userId: workspaceAuthors.userId }).from(workspaceAuthors).innerJoin(workspaceMembers, isAuthor)
          .where(and(eq(workspaceAuthors.tenantId, scope), eq(workspaceAuthors.userId, input.authorUserId), eq(workspaceAuthors.shown, true)));
        if (!shown) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
      }
      const changed = await tx.update(catalogItems).set({ authorUserId: input.authorUserId }).where(and(eq(catalogItems.tenantId, scope), eq(catalogItems.id, item))).returning({ id: catalogItems.id });
      if (!changed.length) throw notFound();
    }
  });
  return getItemAuthor(db, user, tenant, item);
}

/** The author the public sees, or null. The database decides: the item must be open to this viewer and the person still shown and a member. */
export async function publicAuthor(db: Database, slug: string, user?: string): Promise<PublicAuthor | null> {
  if (!freeCatalogEnabled()) return null;
  const query = sql`select public.catalog_author(${slug}) as data`;
  const result = user ? await withUser(db, user, (tx) => tx.execute<{ data: PublicAuthor | null }>(query)) : await db.execute<{ data: PublicAuthor | null }>(query);
  return result.rows[0]?.data ?? null;
}
export async function publicAuthorPhoto(db: Database, slug: string, user?: string) {
  if (!freeCatalogEnabled()) return null;
  const query = sql`select mime, bytes from public.catalog_author_photo(${slug})`;
  const result = user ? await withUser(db, user, (tx) => tx.execute<{ mime: string; bytes: Buffer }>(query)) : await db.execute<{ mime: string; bytes: Buffer }>(query);
  return result.rows[0] ?? null;
}

export type AuthorItem = { slug: string; kind: "course" | "download"; title: string; summary: string; hasCover: boolean };
/** The author an item shows, with their published and listed courses and products in that ministry; null when the item shows nobody. */
export async function publicAuthorWithItems(db: Database, slug: string, user?: string) {
  const author = await publicAuthor(db, slug, user);
  if (!author) return null;
  const query = sql`select public.catalog_author_items(${slug}) as data`;
  const result = user ? await withUser(db, user, (tx) => tx.execute<{ data: AuthorItem[] | null }>(query)) : await db.execute<{ data: AuthorItem[] | null }>(query);
  return { author, items: result.rows[0]?.data ?? [] };
}

// (a) A person's own yes, wherever they gave it, needs only being signed in as them: a lost role never takes away the way to say no.
// Courses and products are one yes, the ministry's articles another; each is taken back on its own.
export type MyAuthorChoice = { tenantId: string; ministry: string; kind: "catalog" | "articles" };
const choicesOpen = () => freeCatalogEnabled() || blogEnabled();
export async function listMyAuthorChoices(db: Database, user: string): Promise<MyAuthorChoice[]> {
  if (!choicesOpen()) return [];
  const rows = await withUser(db, user, (tx) => tx.select({ tenantId: workspaceAuthors.tenantId, shown: workspaceAuthors.shown, articles: workspaceAuthors.articles }).from(workspaceAuthors)
    .where(and(eq(workspaceAuthors.userId, user), or(eq(workspaceAuthors.shown, true), eq(workspaceAuthors.articles, true)))));
  const found = await Promise.all(rows.map((row) => withTenant(db, user, row.tenantId, "workspace:read", async (tx, scope) => {
    const [workspace] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, scope));
    const kinds = [...(row.shown ? ["catalog" as const] : []), ...(row.articles ? ["articles" as const] : [])];
    return kinds.map((kind) => ({ tenantId: scope, ministry: workspace?.name ?? "", kind }));
  }, { allowClosing: true })));
  return found.flat().sort((a, b) => a.ministry.localeCompare(b.ministry) || a.kind.localeCompare(b.kind));
}
const stopInput = z.object({ tenantId: z.uuid(), kind: z.enum(["catalog", "articles"]).default("catalog") }).strict();
export async function stopShowingMe(db: Database, user: string, raw: unknown): Promise<MyAuthorChoice[]> {
  if (!choicesOpen()) throw notFound();
  const { tenantId, kind } = stopInput.parse(raw);
  await withTenant(db, user, tenantId, "workspace:read", (tx, scope) => tx.update(workspaceAuthors).set({ ...(kind === "articles" ? { articles: false } : { shown: false }), updatedAt: new Date() })
    .where(and(eq(workspaceAuthors.tenantId, scope), eq(workspaceAuthors.userId, user))), { allowClosing: true });
  return listMyAuthorChoices(db, user);
}

/** The article's publish step: offered to its writer alone, while their role can be shown and they have a name. */
export type ArticleByline = { mine: boolean; shown: boolean };
export async function articleByline(db: Database, user: string, tenant: string, post: string, raw?: unknown): Promise<ArticleByline> {
  if (!blogEnabled() || !z.uuid().safeParse(tenant).success || !z.uuid().safeParse(post).success) throw notFound();
  const input = raw === undefined ? undefined : z.object({ shown: z.boolean() }).strict().parse(raw);
  const run = withTenant(db, user, tenant, "blog:manage", async (tx, scope) => {
    const [found] = await tx.select({ writer: blogPosts.createdBy }).from(blogPosts).where(and(eq(blogPosts.tenantId, scope), eq(blogPosts.id, post)));
    if (!found) throw notFound();
    const [me] = await tx.select({ name: users.name, role: workspaceMembers.roleId }).from(users)
      .innerJoin(workspaceMembers, and(eq(workspaceMembers.userId, users.id), eq(workspaceMembers.tenantId, scope))).where(eq(users.id, user));
    const mine = found.writer === user && authorRoles.includes(me?.role ?? "") && Boolean(me?.name.trim());
    if (input) {
      // Saying no needs no role (the account page does it too); saying yes is the writer's alone.
      if (input.shown && !mine) throw notFound();
      const updated = await tx.update(workspaceAuthors).set({ articles: input.shown, updatedAt: new Date() }).where(and(eq(workspaceAuthors.tenantId, scope), eq(workspaceAuthors.userId, user)))
        .returning({ userId: workspaceAuthors.userId });
      // A first answer makes the row; it says nothing about courses and products.
      if (!updated.length && input.shown) await tx.execute(sql`insert into workspace_authors (tenant_id, user_id, shown, articles) values (${scope}, ${user}, false, true) on conflict (tenant_id, user_id) do nothing`);
    }
    const [row] = await tx.select({ articles: workspaceAuthors.articles }).from(workspaceAuthors).where(and(eq(workspaceAuthors.tenantId, scope), eq(workspaceAuthors.userId, user)));
    return { mine, shown: row?.articles ?? false };
  });
  // Like the rest of the blog, someone who may not manage it gets the neutral 404.
  return run.catch((error: unknown) => { throw error instanceof AccessError && error.status === 403 ? notFound() : error; });
}
