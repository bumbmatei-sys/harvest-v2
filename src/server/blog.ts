import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gte, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, blogAlbumPhotos, blogPosts, blogSettings, campaigns, users, workspaces, linkedDrafts } from "../db/schema";
import { message } from "../i18n/messages";
import { blogHandleProblem, blogImageIds, blogLimits, blogPostInput, blogPublishInput, blogSettingsInput, blogSlugProblem, BlogBodyError, derivedExcerpt,
  publishProblems, sanitizeBlogBody, slugFromTitle, type ArticleKind, type BlogBody, type BlogCard, type BlogFeedItem, type BlogIndexView, type BlogLatestPost, type BlogPostView, type BlogStatus } from "../lib/blog";
import { DocContentError, emptyContent } from "../lib/docs";
import { suggestHandle } from "../lib/link-in-bio";
import { timeZoneOrDefault } from "../lib/time-zone";
import { blogEnabled } from "./blog-mode";
import { givePageEnabled } from "./give-page-mode";
import { linkInBioEnabled } from "./link-in-bio-mode";
import { AccessError } from "./permissions";
import { withTenant, withUser } from "./tenancy";
import { mayReadAll } from "./files/read-right";

export function requireBlogEnabled() { if (!blogEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable")); }
const uuid = z.uuid();
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const code = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") return;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("cause" in error) return code(error.cause);
};
const constraint = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") return;
  if ("constraint" in error && typeof error.constraint === "string") return error.constraint;
  if ("cause" in error) return constraint(error.cause);
};
const pgMessage = (error: unknown): string => {
  if (!error || typeof error !== "object") return "";
  if ("cause" in error && error.cause) return pgMessage(error.cause) || ("message" in error ? String(error.message) : "");
  return "message" in error ? String(error.message) : "";
};
const iso = (value: Date | string | null | undefined) => value ? new Date(value).toISOString() : null;
const randomSuffix = () => randomBytes(3).toString("hex").slice(0, 4);

// ---- Owner ------------------------------------------------------------------------------------------------------------------------------------------------
export type BlogOwnerSettings = { handle: string; title: string; intro: string | null; version: number; handleLocked: boolean; timeZone: string };
export type BlogListRow = { id: string; title: string; slug: string; status: BlogStatus; publishAt: string | null; publishedAt: string | null; updatedAt: string; author: string | null };
export type BlogOwnerPost = { id: string; version: number; title: string; slug: string; slugLocked: boolean; excerpt: string | null; body: BlogBody;
  kind: "article" | "report"; showProject: boolean; reactions: boolean; harvestPage: boolean; coverFileId: string | null; shareFileId: string | null; seoTitle: string | null; seoDescription: string | null; status: BlogStatus;
  publishAt: string | null; publishedAt: string | null; updatedAt: string };

async function settingsRow(tx: Transaction, tenantId: string, user: string) {
  const [existing] = await tx.select().from(blogSettings).where(eq(blogSettings.tenantId, tenantId));
  if (existing) return existing;
  const [ministry] = await tx.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
  const name = (ministry?.name ?? "").trim().slice(0, blogLimits.blogTitle) || "Blog";
  // Founder decision 27 Nov: the blog uses the ministry's link-in-bio name (/l/<handle> and /blog/<handle>) when there is one, else the name suggestion.
  const { rows: [bio] } = await tx.execute<{ handle: string }>(sql`select handle from bio_pages where tenant_id = ${tenantId}::uuid`);
  const base = suggestHandle(name) || "ministry-blog", candidates = [...(bio?.handle && !blogHandleProblem(bio.handle) ? [bio.handle] : []), base];
  for (let attempt = 0; attempt < 12 + candidates.length - 1; attempt++) {
    const handle = attempt < candidates.length ? candidates[attempt] : `${base.slice(0, 25).replace(/-+$/, "")}-${randomSuffix()}`;
    if (blogHandleProblem(handle)) continue;
    await tx.execute(sql`savepoint blog_create`);
    try {
      const [row] = await tx.insert(blogSettings).values({ tenantId, handle, title: name, createdBy: user }).returning();
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.create", targetId: tenantId });
      return row;
    } catch (error) {
      await tx.execute(sql`rollback to savepoint blog_create`);
      if (code(error) !== "23505") throw error;
      const [raced] = await tx.select().from(blogSettings).where(eq(blogSettings.tenantId, tenantId));
      if (raced) return raced;
    }
  }
  throw new AccessError(409, message("Errors.blogHandleTaken"), { reason: "handle_taken" });
}
async function ownerSettings(tx: Transaction, row: typeof blogSettings.$inferSelect): Promise<BlogOwnerSettings> {
  const [ministry] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, row.tenantId));
  return { handle: row.handle, title: row.title, intro: row.intro, version: row.version, handleLocked: row.firstPublishedAt !== null, timeZone: timeZoneOrDefault(ministry?.timeZone) };
}
const listColumns = { id: blogPosts.id, title: blogPosts.title, slug: blogPosts.slug, status: blogPosts.status, publishAt: blogPosts.publishAt, publishedAt: blogPosts.publishedAt,
  updatedAt: blogPosts.updatedAt, author: users.name };
const listRow = (r: { id: string; title: string; slug: string; status: BlogStatus; publishAt: Date | null; publishedAt: Date | null; updatedAt: Date; author: string | null }): BlogListRow =>
  ({ id: r.id, title: r.title, slug: r.slug, status: r.status, publishAt: iso(r.publishAt), publishedAt: iso(r.publishedAt), updatedAt: iso(r.updatedAt)!, author: r.author });
const ownerPost = (r: typeof blogPosts.$inferSelect): BlogOwnerPost => ({ id: r.id, version: r.version, title: r.title, slug: r.slug, slugLocked: r.firstPublishedAt !== null,
  excerpt: r.excerpt, body: r.body, kind: r.kind, showProject: r.showProject, reactions: r.reactions, harvestPage: r.harvestPage, coverFileId: r.coverFileId, shareFileId: r.shareFileId, seoTitle: r.seoTitle, seoDescription: r.seoDescription, status: r.status,
  publishAt: iso(r.publishAt), publishedAt: iso(r.publishedAt), updatedAt: iso(r.updatedAt)! });

/** The ministry's blog settings and every article (newest change first), created empty the first time an owner or admin opens it. */
export async function getBlog(db: Database, user: string, workspace: string): Promise<{ settings: BlogOwnerSettings; posts: BlogListRow[] }> {
  requireBlogEnabled();
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const row = await settingsRow(tx, tenantId, user);
    const posts = await tx.select(listColumns).from(blogPosts).leftJoin(users, eq(users.id, blogPosts.createdBy))
      .where(eq(blogPosts.tenantId, tenantId)).orderBy(desc(blogPosts.updatedAt), desc(blogPosts.id)).limit(500);
    return { settings: await ownerSettings(tx, row), posts: posts.map(listRow) };
  });
}

/** Title, intro and the blog's address (fixed once an article has been published; refused when another ministry has it). */
export async function saveBlogSettings(db: Database, user: string, workspace: string, raw: unknown): Promise<BlogOwnerSettings> {
  requireBlogEnabled();
  const input = blogSettingsInput.parse(raw), handle = input.handle.trim().toLowerCase();
  const problem = blogHandleProblem(handle);
  if (problem) throw new AccessError(400, message("Errors.blogHandleInvalid"), { reason: `handle_${problem}` });
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const current = await settingsRow(tx, tenantId, user);
    if (current.version !== input.version) throw stale();
    await tx.execute(sql`savepoint blog_settings`);
    try {
      const [row] = await tx.update(blogSettings).set({ handle, title: input.title, intro: input.intro ?? null, version: current.version + 1, updatedAt: new Date() })
        .where(and(eq(blogSettings.tenantId, tenantId), eq(blogSettings.version, current.version))).returning();
      if (!row) throw stale();
      await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.settings", targetId: tenantId, metadata: { version: String(row.version) } });
      return ownerSettings(tx, row);
    } catch (error) {
      if (code(error) === "23505") { await tx.execute(sql`rollback to savepoint blog_settings`); throw new AccessError(409, message("Errors.blogHandleTaken"), { reason: "handle_taken" }); }
      if (code(error) === "23514" && /fixed/.test(pgMessage(error))) { await tx.execute(sql`rollback to savepoint blog_settings`); throw new AccessError(409, message("Errors.blogHandleLocked"), { reason: "handle_locked" }); }
      throw error;
    }
  });
}

/** A new draft with a temporary address (replaced from the title until the first publish): empty, or seeded with a title and a body (a copy of a doc page). */
export async function createBlogPost(db: Database, user: string, workspace: string, seed?: { title: string; body: BlogBody; source?: string }, /** The trip project a mission report is written from. */ campaignId?: string): Promise<BlogOwnerPost> {
  requireBlogEnabled();
  let body: BlogBody = emptyContent();
  if (seed) { try { body = sanitizeBlogBody(seed.body); } catch (error) { refusedBody(error); } }
  // A mission report starts with a line to write on and the place for its album.
  else if (campaignId) body = { type: "doc", content: [{ type: "paragraph" }, { type: "blogAlbum" }] };
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    await settingsRow(tx, tenantId, user);
    if (campaignId) {
      const [project] = await tx.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, campaignId)));
      if (!project) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    }
    const [count] = await tx.select({ n: sql<number>`count(*)::int` }).from(blogPosts).where(eq(blogPosts.tenantId, tenantId));
    if (Number(count?.n ?? 0) >= 2000) throw new AccessError(409, message("Errors.blogTooManyPosts"));
    for (let attempt = 0; attempt < 6; attempt++) {
      await tx.execute(sql`savepoint blog_post_create`);
      try {
        const [row] = await tx.insert(blogPosts).values({ tenantId, slug: `draft-${randomSuffix()}${randomSuffix()}`, body, imageIds: blogImageIds(body), campaignId, kind: campaignId ? "report" : "article", ...(seed ? { title: seed.title.trim().slice(0, blogLimits.title) } : {}), createdBy: user, updatedBy: user }).returning();
        await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.post.create", targetId: row.id, ...(seed?.source ? { metadata: { source: seed.source } } : {}) });
        return ownerPost(row);
      } catch (error) {
        await tx.execute(sql`rollback to savepoint blog_post_create`);
        if (code(error) !== "23505") throw error;
      }
    }
    throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
  });
}

export async function getBlogPost(db: Database, user: string, workspace: string, postId: string): Promise<{ post: BlogOwnerPost; settings: BlogOwnerSettings }> {
  requireBlogEnabled();
  const id = uuid.parse(postId);
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const settings = await settingsRow(tx, tenantId, user);
    const [row] = await tx.select().from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id)));
    if (!row) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    return { post: ownerPost(row), settings: await ownerSettings(tx, settings) };
  });
}

function refusedBody(error: unknown): never {
  if (error instanceof BlogBodyError) {
    const key = error.reason === "IMAGES" ? "Errors.blogTooManyImages" : error.reason === "SIZE" ? "Errors.blogBodyTooLarge" : "Errors.checkTheSuppliedDetails";
    throw new AccessError(400, message(key), { reason: "body" });
  }
  if (error instanceof DocContentError) throw new AccessError(400, message(error.reason === "SIZE" ? "Errors.blogBodyTooLarge" : "Errors.checkTheSuppliedDetails"), { reason: "body" });
  throw error;
}
async function writePost(tx: Transaction, tenantId: string, id: string, version: number, values: Partial<typeof blogPosts.$inferInsert>, savepoint: string) {
  await tx.execute(sql.raw(`savepoint ${savepoint}`));
  try {
    const [row] = await tx.update(blogPosts).set({ ...values, version: version + 1, updatedAt: new Date() })
      .where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id), eq(blogPosts.version, version))).returning();
    if (!row) throw stale();
    return row;
  } catch (error) {
    if (error instanceof AccessError) throw error;
    const sqlCode = code(error), text = pgMessage(error);
    if (sqlCode === "23505" || sqlCode === "23514" || sqlCode === "23503") await tx.execute(sql.raw(`rollback to savepoint ${savepoint}`));
    if (sqlCode === "23505") throw new AccessError(409, message("Errors.blogSlugTaken"), { reason: "slug_taken" });
    if (sqlCode === "23514" && /address is fixed/.test(text)) throw new AccessError(409, message("Errors.blogSlugLocked"), { reason: "slug_locked" });
    if (sqlCode === "23514" && /picture/.test(text) || sqlCode === "23503") throw new AccessError(400, message("Errors.blogPictureUnavailable"), { reason: "picture" });
    if (sqlCode === "23514" && /publish time/.test(text)) throw new AccessError(400, message("Errors.blogScheduleRange"), { reason: "schedule" });
    if (sqlCode === "23514" && (/cannot change/.test(text) || constraint(error) === "blog_posts_status")) throw stale();
    throw error;
  }
}

/** Saves the article's text and settings. The address can change only until the first publish. */
export async function saveBlogPost(db: Database, user: string, workspace: string, postId: string, raw: unknown): Promise<BlogOwnerPost> {
  requireBlogEnabled();
  const id = uuid.parse(postId), input = blogPostInput.parse(raw);
  let body: BlogBody | undefined;
  try { body = input.body === undefined ? undefined : sanitizeBlogBody(input.body); } catch (error) { refusedBody(error); }
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId, _role, access) => {
    const [current] = await tx.select().from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id))).for("update");
    if (!current) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    if (input.version !== undefined && current.version !== input.version) throw stale();
    // A picture the article does not hold yet must be one this person may open: the article would show it to them, and publishing to everyone.
    const held = new Set([current.coverFileId, current.shareFileId, ...current.imageIds]);
    const added = [input.coverFileId, input.shareFileId, ...(body ? blogImageIds(body) : [])].filter((fileId): fileId is string => !!fileId && !held.has(fileId));
    if (!await mayReadAll(tx, tenantId, access, user, added)) throw new AccessError(400, message("Errors.blogPictureUnavailable"), { reason: "picture" });
    let slug = current.slug;
    if (input.slug !== undefined) {
      const wanted = input.slug.trim().toLowerCase();
      if (wanted !== current.slug) {
        if (current.firstPublishedAt) throw new AccessError(409, message("Errors.blogSlugLocked"), { reason: "slug_locked" });
        const problem = blogSlugProblem(wanted);
        if (problem) throw new AccessError(400, message("Errors.blogSlugInvalid"), { reason: `slug_${problem}` });
        slug = wanted;
      }
    }
    const row = await writePost(tx, tenantId, id, current.version, {
      title: input.title, slug, excerpt: input.excerpt ?? null, seoTitle: input.seoTitle ?? null, seoDescription: input.seoDescription ?? null,
      ...(input.coverFileId !== undefined ? { coverFileId: input.coverFileId } : {}), ...(input.shareFileId !== undefined ? { shareFileId: input.shareFileId } : {}),
      ...(body ? { body, imageIds: blogImageIds(body) } : {}),
      ...(input.harvestPage !== undefined ? { harvestPage: input.harvestPage } : {}), ...(input.kind ? { kind: input.kind } : {}), ...(input.showProject !== undefined ? { showProject: input.showProject } : {}), ...(input.reactions !== undefined ? { reactions: input.reactions } : {}), updatedBy: user,
    }, "blog_post_save");
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.post.save", targetId: id, metadata: { version: String(row.version) } });
    return ownerPost(row);
  });
}

/** Publish now, schedule (an instant within the coming year, shown in the ministry's time zone), take a schedule back, or unpublish. */
export async function changeBlogPostState(db: Database, user: string, workspace: string, postId: string, raw: unknown): Promise<BlogOwnerPost> {
  requireBlogEnabled();
  const id = uuid.parse(postId), input = blogPublishInput.parse(raw);
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const [current] = await tx.select().from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id))).for("update");
    if (!current) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    if (current.version !== input.version) throw stale();
    if (input.action === "publish" || input.action === "schedule") {
      if (current.status === "published") throw stale();
      const shown = (await tx.select({ fileId: blogAlbumPhotos.fileId }).from(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id), eq(blogAlbumPhotos.chosen, true)))).length;
      const problems = publishProblems(current, shown);
      if (problems.length) throw new AccessError(400, message("Errors.blogNotReady"), { reason: `missing_${problems[0]}` });
      // A story made from a project, event or document is asked about before it goes out (U07-03). A "yes" never gets here: it stays a draft.
      if (!input.namesChecked) {
        const [made] = await tx.select({ id: linkedDrafts.id }).from(linkedDrafts)
          .where(and(eq(linkedDrafts.tenantId, tenantId), eq(linkedDrafts.targetKind, "article"), eq(linkedDrafts.targetId, id))).limit(1);
        // So is a mission report, and any article that shows people in photos.
        if (made || current.kind === "report" || shown) throw new AccessError(409, message("Errors.blogNamesQuestion"), { reason: "names_question" });
      }
    }
    if (input.action === "unschedule" && current.status !== "scheduled") throw stale();
    if (input.action === "unpublish" && current.status !== "published") throw stale();
    let values: Partial<typeof blogPosts.$inferInsert>;
    // The database replaces this with its own clock (blog_posts_guard), so a manual publish always reads now().
    if (input.action === "publish") values = { status: "published", publishedAt: new Date(), publishAt: null, scheduledBy: null };
    else if (input.action === "schedule") {
      const at = new Date(input.at);
      if (!(at.getTime() > Date.now() + 30_000) || at.getTime() > Date.now() + blogLimits.scheduleHorizonDays * 86_400_000) throw new AccessError(400, message("Errors.blogScheduleRange"), { reason: "schedule" });
      values = { status: "scheduled", publishAt: at, publishedAt: null, scheduledBy: user };
    } else values = { status: "draft", publishAt: null, publishedAt: null, scheduledBy: null };
    const row = await writePost(tx, tenantId, id, current.version, { ...values, updatedBy: user }, "blog_post_state");
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: `blog.post.${input.action}`, targetId: id, metadata: { version: String(row.version) } });
    return ownerPost(row);
  });
}

export async function deleteBlogPost(db: Database, user: string, workspace: string, postId: string, version: unknown): Promise<{ deleted: true }> {
  requireBlogEnabled();
  const id = uuid.parse(postId), expected = z.number().int().min(1).parse(version);
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const [row] = await tx.delete(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id), eq(blogPosts.version, expected))).returning({ id: blogPosts.id });
    if (!row) throw stale();
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.post.delete", targetId: id });
    return { deleted: true };
  });
}

/** For the Social Planner: scheduled and published articles whose time falls in [from, to). Empty for anyone who cannot manage the blog. */
export type PlannerArticle = { id: string; title: string; status: "scheduled" | "published"; at: string; slug: string; handle: string; harvestPage: boolean };
export async function plannerArticles(db: Database, user: string, workspace: string, range: { from: string; to: string }): Promise<PlannerArticle[]> {
  requireBlogEnabled();
  const from = new Date(z.iso.datetime({ offset: true }).parse(range.from)), to = new Date(z.iso.datetime({ offset: true }).parse(range.to));
  if (!(to > from) || to.getTime() - from.getTime() > 400 * 86_400_000) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const [settings] = await tx.select({ handle: blogSettings.handle }).from(blogSettings).where(eq(blogSettings.tenantId, tenantId));
    if (!settings) return [];
    const rows = await tx.select({ id: blogPosts.id, title: blogPosts.title, slug: blogPosts.slug, status: blogPosts.status, publishAt: blogPosts.publishAt, publishedAt: blogPosts.publishedAt, harvestPage: blogPosts.harvestPage })
      .from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), or(
        and(eq(blogPosts.status, "scheduled"), gte(blogPosts.publishAt, from), lt(blogPosts.publishAt, to)),
        and(eq(blogPosts.status, "published"), gte(blogPosts.publishedAt, from), lt(blogPosts.publishedAt, to)))))
      .orderBy(asc(sql`coalesce(${blogPosts.publishAt}, ${blogPosts.publishedAt})`), asc(blogPosts.id)).limit(500);
    return rows.map((r) => ({ id: r.id, title: r.title, slug: r.slug, handle: settings.handle, harvestPage: r.harvestPage, status: r.status as "scheduled" | "published", at: iso(r.status === "scheduled" ? r.publishAt : r.publishedAt)! }));
  });
}

// ---- Public -----------------------------------------------------------------------------------------------------------------------------------------------
type RawCard = { slug: string; title: string; excerpt: string | null; publishedAt: string; coverId: string | null; lead: string; words: number; photos?: number; report?: boolean };
const card = (raw: RawCard): BlogCard => ({ slug: raw.slug, title: raw.title, excerpt: derivedExcerpt(raw.excerpt, { type: "doc", content: [{ type: "paragraph", content: raw.lead ? [{ type: "text", text: raw.lead }] : [] }] }),
  publishedAt: iso(raw.publishedAt)!, hasCover: Boolean(raw.coverId), coverId: raw.coverId, readingMinutes: raw.words === 0 ? 0 : Math.max(1, Math.ceil(raw.words / 200)), ...(raw.photos ? { photos: raw.photos } : {}), ...(raw.report ? { report: true } : {}) });
const handleOk = (handle: string) => /^[a-z0-9-]{3,30}$/.test(handle);
async function definer<T>(db: Database, query: ReturnType<typeof sql>): Promise<T | null> {
  return db.transaction(async (tx) => (await tx.execute<{ v: T | null }>(query)).rows[0]?.v ?? null);
}

/** A page of the blog's published articles, newest first. Null for an unknown address or a page past the end (other than the first). */
export async function publicBlogIndex(db: Database, handle: string, page = 1, kind?: ArticleKind): Promise<BlogIndexView | null> {
  if (!blogEnabled() || !handleOk(handle) || !Number.isInteger(page) || page < 1 || page > 10_000) return null;
  const raw = await definer<{ handle: string; title: string; intro: string | null; total: number; reports: number; articles: number; posts: RawCard[] }>(db, sql`select public.blog_public_index(${handle}, ${page}, ${blogLimits.pageSize}, ${kind ?? null}) as v`);
  if (!raw) return null;
  const pages = Math.max(1, Math.ceil(raw.total / blogLimits.pageSize));
  if (page > pages) return null;
  return { handle: raw.handle, title: raw.title, intro: raw.intro, page, pages, total: raw.total, reports: raw.reports, articles: raw.articles, ...(kind ? { kind } : {}), posts: await withWriters(db, raw.handle, raw.posts.map(card)) };
}

/** One published article with up to three more. Null when it is not published (draft, scheduled, unknown: the same answer). */
export async function publicBlogPost(db: Database, handle: string, slug: string): Promise<BlogPostView | null> {
  if (!blogEnabled() || !handleOk(handle) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const raw = await definer<RawCard & { body: BlogBody; seoTitle: string | null; seoDescription: string | null; shareId: string | null; updatedAt: string; blog: { handle: string; title: string }; more: (RawCard & { writer: string | null })[];
    writer: BlogPostView["writer"]; closing: BlogPostView["closing"] }>(db,
    sql`select public.blog_public_post(${handle}, ${slug}) as v`);
  if (!raw) return null;
  let body: BlogBody;
  try { body = sanitizeBlogBody(raw.body); } catch { body = emptyContent(); }
  return { ...card(raw), body, seoTitle: raw.seoTitle, seoDescription: raw.seoDescription, shareId: raw.shareId, updatedAt: iso(raw.updatedAt)!, blog: raw.blog, summary: raw.excerpt, more: raw.more.map((other) => ({ ...card(other), writer: other.writer })),
    writer: raw.writer, closing: givePageEnabled() ? raw.closing : null };
}

/** The feed's blog and newest articles (with bodies). Null for an unknown address. */
export async function publicBlogFeed(db: Database, handle: string): Promise<{ handle: string; title: string; intro: string | null; items: BlogFeedItem[] } | null> {
  if (!blogEnabled() || !handleOk(handle)) return null;
  const raw = await definer<{ handle: string; title: string; intro: string | null; items: (Omit<BlogFeedItem, "excerpt"> & { excerpt: string | null })[] }>(db, sql`select public.blog_public_feed(${handle}, ${blogLimits.feedItems}) as v`);
  if (!raw) return null;
  return { handle: raw.handle, title: raw.title, intro: raw.intro, items: raw.items.map((item) => {
    let body: BlogBody;
    try { body = sanitizeBlogBody(item.body); } catch { body = emptyContent(); }
    return { slug: item.slug, title: item.title, excerpt: derivedExcerpt(item.excerpt, body), publishedAt: iso(item.publishedAt)!, updatedAt: iso(item.updatedAt)!, body };
  }) };
}

/** A picture of a published article, for the signed redirect. Null otherwise. */
export async function publicBlogImage(db: Database, handle: string, fileId: string): Promise<{ key: string; name: string; mime: string } | null> {
  if (!blogEnabled() || !handleOk(handle) || !uuid.safeParse(fileId).success) return null;
  return definer(db, sql`select public.blog_public_image(${handle}, ${fileId}::uuid) as v`);
}

/** The page's Articles block for a visitor: up to three published articles of the ministry whose page has this address, and how many it has in all. */
export async function publicBioArticles(db: Database, bioHandle: string, slugs: readonly string[] | null, kind?: ArticleKind): Promise<{ handle: string; total: number; posts: BlogCard[] } | null> {
  if (!blogEnabled()) return null;
  const chosen = slugs?.filter((s) => blogSlugProblem(s) === null) ?? null;
  if (chosen && chosen.length === 0) return null;
  const raw = await definer<{ handle: string; total: number; posts: RawCard[] }>(db, sql`select public.bio_public_articles(${bioHandle}, ${chosen ? sql`array[${sql.join(chosen.map((s) => sql`${s}`), sql`, `)}]::text[]` : sql`null::text[]`}, ${kind ?? null}) as v`);
  return raw ? { handle: raw.handle, total: raw.total, posts: await withWriters(db, raw.handle, raw.posts.map(card)) } : null;
}

/** Each card with its writer's name, only where that person said yes for articles (the database decides; 0361's rule). */
async function withWriters<T extends { slug: string }>(db: Database, handle: string, posts: T[]): Promise<(T & { writer?: string })[]> {
  if (!posts.length) return posts;
  const names = await definer<Record<string, string>>(db, sql`select public.blog_public_writers(${handle}, array[${sql.join(posts.map((post) => sql`${post.slug}`), sql`, `)}]::text[]) as v`);
  return posts.map((post) => names?.[post.slug] ? { ...post, writer: names[post.slug] } : post);
}

/** The published page of the ministry behind a blog address, for the article list's "back". Null when it has none. */
export async function publicPageForBlog(db: Database, blogHandle: string): Promise<string | null> {
  if (!blogEnabled() || !linkInBioEnabled() || blogHandleProblem(blogHandle) !== null) return null;
  return await definer<string | null>(db, sql`select public.bio_public_handle_for_blog(${blogHandle}) as v`) ?? null;
}

/** The ministry behind a published article: its name, and whether Settings shows its logo to everyone. Used where it has no published page. */
export async function publicBlogMinistry(db: Database, handle: string): Promise<{ name: string; picture: boolean } | null> {
  if (!blogEnabled() || !handleOk(handle)) return null;
  return await definer<{ name: string; picture: boolean } | null>(db, sql`select public.blog_public_ministry(${handle}) as v`) ?? null;
}

/** That logo, for the signed redirect. Null when there is none to show. */
export async function publicBlogMinistryPicture(db: Database, handle: string): Promise<{ key: string; name: string; mime: string } | null> {
  if (!blogEnabled() || !handleOk(handle)) return null;
  return await definer<{ key: string; name: string; mime: string } | null>(db, sql`select public.blog_public_ministry(${handle}, true) as v`) ?? null;
}

/**
 * Interface for the link-in-bio "blog" block: a ministry's newest published articles (`limit`, 1 to 12), or the chosen ones by address in the given order.
 * Published content only, so the public page and the owner's preview can both call it. An empty list when the ministry has no blog or the module is off.
 */
export async function latestBlogPosts(db: Database, tenantId: string, options: { limit?: number; slugs?: readonly string[]; kind?: ArticleKind } = {}): Promise<BlogLatestPost[]> {
  if (!blogEnabled() || !uuid.safeParse(tenantId).success) return [];
  const limit = Math.min(blogLimits.latest, Math.max(1, Math.trunc(options.limit ?? 3)));
  const slugs = (options.slugs ?? []).filter((s) => blogSlugProblem(s) === null).slice(0, blogLimits.latest);
  const raw = await definer<(RawCard & { handle: string })[]>(db, sql`select public.blog_public_latest(${tenantId}::uuid, ${limit}, ${slugs.length ? sql`array[${sql.join(slugs.map((s) => sql`${s}`), sql`, `)}]::text[]` : sql`null::text[]`}, ${options.kind ?? null}) as v`);
  const posts = (raw ?? []).map((r) => { const c = card(r); return { handle: r.handle, slug: c.slug, title: c.title, excerpt: c.excerpt, publishedAt: c.publishedAt, coverId: c.coverId, readingMinutes: c.readingMinutes, path: `/blog/${r.handle}/${c.slug}`, ...(c.photos ? { photos: c.photos } : {}), ...(c.report ? { report: true } : {}) }; });
  return posts.length ? withWriters(db, posts[0].handle, posts) : posts;
}

/** A new article's address from its title, made unique within the ministry (for the editor's first save). */
export async function suggestBlogSlug(db: Database, user: string, workspace: string, title: string, postId: string): Promise<string> {
  requireBlogEnabled();
  const id = uuid.parse(postId), base = slugFromTitle(title, 70) || "article";
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const taken = new Set((await tx.select({ slug: blogPosts.slug }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), sql`${blogPosts.id} <> ${id}`,
      or(eq(blogPosts.slug, base), sql`${blogPosts.slug} like ${`${base}-%`}`)))).map((r) => r.slug));
    if (!taken.has(base)) return base;
    for (let n = 2; n < 100; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
    return `${base}-${randomSuffix()}`;
  });
}

/** A published article's hearts, and the reader's own; with `on`, the signed-in person gives or takes back theirs. Null when it has none to give. */
export async function blogHeart(db: Database, handle: string, slug: string, user: string | null, on: boolean | null = null): Promise<{ count: number; mine: boolean } | null> {
  if (!blogEnabled() || !handleOk(handle) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const read = async (tx: Transaction) => (await tx.execute<{ v: { count: number; mine: boolean } | null }>(sql`select public.blog_heart(${handle}, ${slug}, ${on}::boolean) as v`)).rows[0]?.v ?? null;
  return user ? withUser(db, user, read) : db.transaction(read);
}
