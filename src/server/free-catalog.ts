import { randomUUID } from "node:crypto";
import { checkCapacity } from "./plans";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, catalogItems, catalogLessonAttachments, catalogLessons, catalogLevels, catalogSections, catalogFiles, communities, communityProductLinks, files } from "../db/schema";
import { catalogPublicationVisibilities, legacyCatalogVisibility, type CatalogKind, type CatalogPublicationVisibility, lessonBodyBytes } from "../lib/catalog";
import { catalogCardPrice, openCardPrice, type LandingAuthor, type LandingPrice } from "../lib/catalog-landing";
import { coverMimes } from "../lib/forum";
import type { RichDoc } from "../lib/rich-text";
import { refusedLessonLink, safeLessonHref, sanitizeDocContent } from "../lib/docs";
import { parseVideoLink, type LessonVideo } from "../lib/lesson-video";
import { labelLimit, maxLevels, maxSections, type CourseLabels } from "../lib/course-structure";
import { noteLimit, validNote, type ProgressSummary } from "../lib/course-progress";
import { suppressSmall } from "../lib/connect-retention";
import { message } from "../i18n/messages";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { discardSample, dropObjects } from "./catalog-sample";
import { refreshDiscoverListing } from "./discover/refresh";
import { AccessError } from "./permissions";
import { mergeSave } from "./changed-meanwhile";
import { withTenant, withUser } from "./tenancy";
import { FILE_MIME_TYPES } from "../lib/files";
import { appLink } from "../lib/site-address";

const uuid = z.uuid();
const slugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/);
const title = z.string().trim().min(1).max(120).refine((value) => !value.includes("\u0000"));
const version = z.number().int().min(1).max(2_147_483_646);
const fields = {
  title, slug: slugSchema, summary: z.string().max(2000).refine((value) => !value.includes("\u0000")).default(""),
  visibility: z.enum(["hidden", "unlisted", "listed", "community", "public"]).default("hidden"),
  coverFileId: uuid.nullable().optional(),
};
const plain = (value: string) => !/[\u0000-\u001f\u007f]/.test(value);
const attachmentIds = z.array(uuid).max(20).refine(ids => new Set(ids).size === ids.length);
// 0212: Scripture is plain text (line breaks kept, other control characters refused); the outline is up to 30 short points, blank ones dropped. Empty is null.
const scripture = z.string().max(2000).refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))
  .nullable().optional().transform((value) => value === undefined ? undefined : value?.trim() || null);
const outline = z.array(z.string().max(200).refine(plain)).max(60).nullable().optional()
  .transform((items) => { if (items === undefined) return undefined; const kept = (items ?? []).map((item) => item.trim()).filter(Boolean); return kept.length ? kept : null; })
  .refine((items) => !items || items.length <= 30, "Too many outline points");
// A link a lesson cannot keep refuses the save; it is never dropped behind the author's back.
const lessonBody = (input: unknown) => { try { return refusedLessonLink(input) === null ? sanitizeDocContent(input, undefined, safeLessonHref) as unknown as RichDoc : null; } catch { return null; } };
const lesson = z.object({ attachmentFileIds: attachmentIds.optional(), id: uuid.optional(), title, published: z.boolean(), body: z.unknown(), videoUrl: z.string().max(2048).nullable().optional(),
  scripture, outline, durationMinutes: z.number().int().min(1).max(1440).nullable().optional(), videoLesson: z.boolean().optional() }).strict()
  .transform(({ videoUrl, ...input }, ctx) => {
    // A lesson's text follows the Docs rules (its editor is the Docs one); the earlier rich text is a part of them.
    const body = lessonBody(input.body);
    if (!body || Buffer.byteLength(JSON.stringify(body)) > lessonBodyBytes) {
      ctx.addIssue({ code: "custom", path: ["body"], message: "Invalid lesson body" });
      return z.NEVER;
    }
    // The pasted link is parsed to an allow-listed provider and video id; only those are stored.
    const video: LessonVideo | null = videoUrl?.trim() ? parseVideoLink(videoUrl) : null;
    if (videoUrl?.trim() && !video) {
      ctx.addIssue({ code: "custom", path: ["videoUrl"], message: "Invalid video link" });
      return z.NEVER;
    }
    return { ...input, body, video };
  });
// Level and section titles may be empty: the screens then show the course's label and number ("Week 2").
const partTitle = z.string().trim().max(120).refine(plain).default("");
const section = z.object({ id: uuid.optional(), title: partTitle, lessons: z.array(lesson).max(50).default([]) }).strict();
const level = z.object({ id: uuid.optional(), title: partTitle, sections: z.array(section).max(maxSections).default([]) }).strict();
const label = z.string().trim().max(labelLimit).refine(plain).nullable().optional().transform((value) => value || null);
const labels = z.object({ level: label, section: label, lesson: label }).strict();
/**
 * A course's content, in one of three shapes: `levels` (each holding sections), `sections` (no levels), or the original flat `lessons`, which
 * become one untitled section. Positions follow the nesting order, so the lesson order is one list across the course.
 */
const course = z.object({ ...fields, kind: z.literal("course"), labels: labels.optional(), lessons: z.array(lesson).max(50).optional(),
  sections: z.array(section).max(maxSections).optional(), levels: z.array(level).max(maxLevels).optional() }).strict()
  .superRefine((input, ctx) => {
    if ([input.lessons, input.sections, input.levels].filter((part) => part !== undefined).length > 1)
      ctx.addIssue({ code: "custom", message: "Send one course shape" });
    const parts = input.levels ? input.levels.flatMap((row) => row.sections) : input.sections ?? [];
    if (parts.length > maxSections) ctx.addIssue({ code: "custom", path: ["sections"], message: "Too many sections" });
    if (parts.reduce((sum, row) => sum + row.lessons.length, 0) > 50) ctx.addIssue({ code: "custom", path: ["lessons"], message: "Too many lessons" });
  });
const draft = z.discriminatedUnion("kind", [
  course,
  z.object({ ...fields, kind: z.literal("download"), fileIds: z.array(uuid).max(20)
    .refine((ids) => new Set(ids).size === ids.length).default([]), fileTitles: z.record(uuid, z.string().trim().max(120)).default({}) }).strict(),
]);
// `live`: the owner's deliberate "Save changes" to a published item; drafts need no flag.
const edit = z.object({ version, draft, live: z.boolean().optional() }).strict();
const transition = z.object({ version, state: z.enum(["draft", "published", "archived"]) }).strict();
const link = z.object({ position: z.number().int().min(0).max(1000) }).strict();
const notFound = () => new AccessError(404, message("Errors.catalogItemNotFound"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));

type Draft = z.infer<typeof draft>;
type Item = typeof catalogItems.$inferSelect;
type Metadata = { slug: string; title: string; summary: string; kind: Item["kind"]; priceLabel?: string; price?: LandingPrice | null; hasCover?: boolean;
  /** 0223: the author with a public author page in the item's ministry, else null. */
  author?: LandingAuthor | null };
type Content = Metadata & { lessons: { id: string; title: string; body: RichDoc; sectionId?: string; durationMinutes?: number | null; video?: LessonVideo | null; scripture?: string | null; outline?: string[] | null }[]; files: { id: string; name: string }[];
  labels?: CourseLabels; levels?: { id: string; title: string }[]; sections?: { id: string; levelId: string | null; title: string }[];
  /** 0131: the caller's own completed lessons and notes (published lessons only). */
  completed?: string[]; notes?: { lessonId: string; body: string }[] };
type CourseInput = Extract<Draft, { kind: "course" }>;
type LessonInput = NonNullable<CourseInput["lessons"]>[number];

/** The nested course input as rows in course order: levels, sections (each naming its level) and lessons (each naming its section). */
function flatten(input: CourseInput) {
  const levels: { id?: string; key: string; title: string }[] = [];
  const sections: { id?: string; key: string; level: string | null; title: string }[] = [];
  const lessons: (LessonInput & { section: string })[] = [];
  const addSection = (row: z.infer<typeof section>, level: string | null) => {
    const key = row.id ?? randomUUID();
    sections.push({ id: row.id, key, level, title: row.title });
    for (const item of row.lessons) lessons.push({ ...item, section: key });
  };
  if (input.levels) for (const row of input.levels) {
    const key = row.id ?? randomUUID();
    levels.push({ id: row.id, key, title: row.title });
    for (const part of row.sections) addSection(part, key);
  }
  else if (input.sections) for (const part of input.sections) addSection(part, null);
  else if (input.lessons?.length) addSection({ title: "", lessons: input.lessons }, null);
  return { levels, sections, lessons };
}

function ensureEnabled() {
  if (!freeCatalogEnabled()) throw notFound();
}
async function ministry<T>(db: Database, user: string, workspace: string, write: boolean,
  run: (tx: Transaction, tenant: string, role: string) => Promise<T>) {
  ensureEnabled();
  if (!uuid.safeParse(workspace).success) throw notFound();
  try {
    return await withTenant(db, user, workspace, write ? "catalog:manage" : "catalog:read", run);
  } catch (error) {
    if (error instanceof AccessError && error.status === 403) throw notFound();
    type DatabaseError = { code?: string; constraint?: string };
    const failure = (error as { cause?: DatabaseError })?.cause ?? (error as DatabaseError);
    if (failure?.code === "23505") {
      if (failure.constraint === "catalog_items_slug_unique") {
        throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: "address_unavailable" });
      }
      throw conflict();
    }
    throw error;
  }
}
function itemScope(tenant: string, id: string) {
  if (!uuid.safeParse(id).success) throw notFound();
  return and(eq(catalogItems.tenantId, tenant), eq(catalogItems.id, id));
}
async function lockItem(tx: Transaction, tenant: string, id: string) {
  const [item] = await tx.select().from(catalogItems).where(itemScope(tenant, id)).for("update");
  if (!item) throw notFound();
  return item;
}
const editorialMetadata = {
  id: catalogItems.id, kind: catalogItems.kind, slug: catalogItems.slug, title: catalogItems.title, summary: catalogItems.summary,
  state: catalogItems.state, visibility: catalogItems.visibility, coverFileId: catalogItems.coverFileId, priceLabel: catalogItems.priceLabel, version: catalogItems.version, updatedAt: catalogItems.updatedAt,
};
const catalogView = <T extends Pick<Item, "visibility" | "state">>(row: T) => {
  const visibility = legacyCatalogVisibility(row.visibility);
  const publicationVisibility: CatalogPublicationVisibility = row.state === "draft" ? "draft"
    : visibility === "listed" ? "public" : visibility === "hidden" ? "community" : "unlisted";
  return { ...row, visibility, publicationVisibility };
};
const audit = (tx: Transaction, tenantId: string, actorId: string, action: string, item: Item) =>
  tx.insert(auditLogs).values({ tenantId, actorId, action, targetId: item.id, metadata: { state: item.state, version: String(item.version) } });

async function staffCardPrices(tx: Transaction, tenant: string, items: readonly { id: string }[]) {
  if (!items.length) return {};
  const { rows: [row] } = await tx.execute<{ prices: Record<string, LandingPrice> }>(sql`
    select public.catalog_staff_card_prices(${tenant}::uuid,${sql.param(items.map(item => item.id))}::uuid[]) as prices`);
  return row.prices;
}

/** `kind` narrows on the server, so a page of 50 is 50 of that kind and "Load more" reaches every one. */
export function listCatalog(db: Database, user: string, tenant: string, after: string | null, kind: string | null = null, order: string | null = null) {
  // "recent": the latest edits across the whole catalog, one page of them and no cursor.
  return ministry(db, user, tenant, false, async (tx, scope) => {
    const items = await tx.select(editorialMetadata).from(catalogItems)
      .where(and(eq(catalogItems.tenantId, scope), after === null ? undefined : sql`${catalogItems.id} > ${uuid.parse(after)}::uuid`,
        kind === null ? undefined : eq(catalogItems.kind, z.enum(["course", "download"]).parse(kind))))
      .orderBy(...(order === "recent" ? [desc(catalogItems.updatedAt), desc(catalogItems.id)] : [catalogItems.id])).limit(50);
    const prices = await staffCardPrices(tx, scope, items);
    return items.map(({ priceLabel, ...item }) => ({ ...catalogView(item), ...catalogCardPrice(prices[item.id] ?? null, priceLabel) }));
  });
}
export function getCatalogDraft(db: Database, user: string, tenant: string, id: string) {
  return ministry(db, user, tenant, false, async (tx, scope, role) => {
    const author = role === "owner" || role === "admin";
    const query = tx.select(editorialMetadata).from(catalogItems).where(itemScope(scope, id));
    const [item] = await (author ? query.for("share") : query);
    if (!item) throw notFound();
    if (!author) return catalogView(item);
    const rows = await tx.select({ id: catalogLessons.id, title: catalogLessons.title, body: catalogLessons.body, published: catalogLessons.published,
      sectionId: catalogLessons.sectionId, videoProvider: catalogLessons.videoProvider, videoId: catalogLessons.videoId,
      scripture: catalogLessons.scripture, outline: catalogLessons.outline, durationMinutes: catalogLessons.durationMinutes, videoLesson: catalogLessons.videoLesson })
      .from(catalogLessons).where(and(eq(catalogLessons.tenantId, scope), eq(catalogLessons.itemId, id))).orderBy(asc(catalogLessons.position));
    const attachments = await tx.select({ lessonId: catalogLessonAttachments.lessonId, fileId: catalogLessonAttachments.fileId })
      .from(catalogLessonAttachments).where(and(eq(catalogLessonAttachments.tenantId, scope), eq(catalogLessonAttachments.itemId, id)))
      .orderBy(catalogLessonAttachments.position);
    const lessons = rows.map(({ videoProvider, videoId, ...row }) => ({ ...row,
      attachmentFileIds: attachments.filter(file => file.lessonId === row.id).map(file => file.fileId), video: videoProvider && videoId ? { provider: videoProvider, id: videoId } : null }));
    const levels = await tx.select({ id: catalogLevels.id, title: catalogLevels.title }).from(catalogLevels)
      .where(and(eq(catalogLevels.tenantId, scope), eq(catalogLevels.itemId, id))).orderBy(asc(catalogLevels.position));
    const sections = await tx.select({ id: catalogSections.id, levelId: catalogSections.levelId, title: catalogSections.title }).from(catalogSections)
      .where(and(eq(catalogSections.tenantId, scope), eq(catalogSections.itemId, id))).orderBy(asc(catalogSections.position));
    const [named] = await tx.select({ level: catalogItems.levelLabel, section: catalogItems.sectionLabel, lesson: catalogItems.lessonLabel })
      .from(catalogItems).where(itemScope(scope, id));
    const downloads = await tx.select({ id: catalogFiles.fileId, title: catalogFiles.title }).from(catalogFiles)
      .where(and(eq(catalogFiles.tenantId, scope), eq(catalogFiles.itemId, id))).orderBy(asc(catalogFiles.position));
    // The communities that show this item on their shelf (a link confers no access). Authors only, like the lessons.
    const shelves = await tx.select({ id: communityProductLinks.communityId }).from(communityProductLinks)
      .where(and(eq(communityProductLinks.tenantId, scope), eq(communityProductLinks.itemId, id))).orderBy(asc(communityProductLinks.communityId));
    return { ...catalogView(item), lessons, levels, sections, labels: named, fileIds: downloads.map((file) => file.id), fileTitles: Object.fromEntries(downloads.flatMap((file) => file.title ? [[file.id, file.title]] : [])), communityIds: shelves.map((link) => link.id) };
  });
}
async function writeDraft(tx: Transaction, item: Item, input: Draft) {
  if (input.kind === "course") {
    const owner = { tenantId: item.tenantId, itemId: item.id };
    const scope = and(eq(catalogLessons.tenantId, item.tenantId), eq(catalogLessons.itemId, item.id));
    const sectionScope = and(eq(catalogSections.tenantId, item.tenantId), eq(catalogSections.itemId, item.id));
    const levelScope = and(eq(catalogLevels.tenantId, item.tenantId), eq(catalogLevels.itemId, item.id));
    const { levels, sections, lessons } = flatten(input);
    // A supplied id must already belong to this course (and appear once); anything else is the same unavailable answer as a missing item.
    const known = (rows: { id?: string }[], stored: { id: string }[]) => {
      const ids = rows.flatMap((row) => row.id ? [row.id] : []), old = new Set(stored.map((row) => row.id));
      if (new Set(ids).size !== ids.length || ids.some((id) => !old.has(id))) throw notFound();
    };
    known(lessons, await tx.select({ id: catalogLessons.id }).from(catalogLessons).where(scope));
    known(sections, await tx.select({ id: catalogSections.id }).from(catalogSections).where(sectionScope));
    known(levels, await tx.select({ id: catalogLevels.id }).from(catalogLevels).where(levelScope));
    // Upserts by id (0131): a kept lesson keeps its row, so learner progress and notes on it survive edits and reorders. Position uniques are checked at
    // commit, so swapped positions do not collide midway. Only the rows the owner removed are deleted, after everything kept has moved off them.
    const upsert = <T extends typeof catalogLevels | typeof catalogSections | typeof catalogLessons>(table: T, set: Record<string, unknown>) =>
      ({ target: [table.tenantId, table.itemId, table.id], set });
    if (levels.length) await tx.insert(catalogLevels).values(levels.map((row, position) => ({ ...owner, id: row.key, title: row.title, position })))
      .onConflictDoUpdate(upsert(catalogLevels, { title: sql`excluded.title`, position: sql`excluded.position` }));
    if (sections.length) await tx.insert(catalogSections).values(sections.map((row, position) =>
      ({ ...owner, id: row.key, levelId: row.level, title: row.title, position })))
      .onConflictDoUpdate(upsert(catalogSections, { title: sql`excluded.title`, position: sql`excluded.position`, levelId: sql`excluded.level_id` }));
    // Omitted lesson metadata keeps its stored values (like attachmentFileIds); null clears them.
    const omitted = lessons.filter((row) => row.id && (row.scripture === undefined || row.outline === undefined || row.durationMinutes === undefined || row.videoLesson === undefined)).map((row) => row.id as string);
    const stored = new Map(omitted.length ? (await tx.select({ id: catalogLessons.id, scripture: catalogLessons.scripture, outline: catalogLessons.outline, durationMinutes: catalogLessons.durationMinutes, videoLesson: catalogLessons.videoLesson })
      .from(catalogLessons).where(and(scope, inArray(catalogLessons.id, omitted)))).map((row) => [row.id, row] as const) : []);
    for (const row of lessons) {
      const kept = row.id ? stored.get(row.id) : undefined;
      if (row.scripture === undefined) row.scripture = kept?.scripture ?? null;
      if (row.outline === undefined) row.outline = kept?.outline ?? null;
      if (row.durationMinutes === undefined) row.durationMinutes = kept?.durationMinutes ?? null;
      if (row.videoLesson === undefined) row.videoLesson = kept?.videoLesson ?? false;
    }
    const lessonRows = lessons.map(({ section: sectionId, video, id, attachmentFileIds, ...row }, position) =>
      ({ record: { ...row, ...owner, id: id ?? randomUUID(), position, sectionId, videoProvider: video?.provider ?? null, videoId: video?.id ?? null }, attachmentFileIds }));
    if (lessonRows.length) await tx.insert(catalogLessons).values(lessonRows.map(({ record }) => record))
      .onConflictDoUpdate(upsert(catalogLessons, { title: sql`excluded.title`, body: sql`excluded.body`, published: sql`excluded.published`, position: sql`excluded.position`,
        sectionId: sql`excluded.section_id`, videoProvider: sql`excluded.video_provider`, videoId: sql`excluded.video_id`,
        scripture: sql`excluded.scripture`, outline: sql`excluded.outline`, durationMinutes: sql`excluded.duration_minutes`, videoLesson: sql`excluded.video_lesson` }));
    const configured = lessonRows.filter(row => row.attachmentFileIds !== undefined);
    const requested = [...new Set(configured.flatMap(row => row.attachmentFileIds ?? []))];
    await requireCatalogAssets(tx, item.tenantId, requested);
    if (configured.length) {
      await tx.delete(catalogLessonAttachments).where(and(eq(catalogLessonAttachments.tenantId, item.tenantId),
        eq(catalogLessonAttachments.itemId, item.id), inArray(catalogLessonAttachments.lessonId, configured.map(({ record }) => record.id))));
      const attachments = configured.flatMap(({ record, attachmentFileIds }) =>
        (attachmentFileIds ?? []).map((fileId, position) => ({ ...owner, lessonId: record.id, fileId, position })));
      if (attachments.length) await tx.insert(catalogLessonAttachments).values(attachments);
    }
    const keep = (ids: string[], column: typeof catalogLessons.id | typeof catalogSections.id | typeof catalogLevels.id) =>
      ids.length ? sql`${column} not in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})` : sql`true`;
    await tx.delete(catalogLessons).where(and(scope, keep(lessonRows.map(({ record }) => record.id), catalogLessons.id)));
    await tx.delete(catalogSections).where(and(sectionScope, keep(sections.map((row) => row.key), catalogSections.id)));
    await tx.delete(catalogLevels).where(and(levelScope, keep(levels.map((row) => row.key), catalogLevels.id)));
  } else {
    if (input.fileIds.length) {
      const found = await tx.select({ id: files.id }).from(files).where(and(eq(files.tenantId, item.tenantId),
        eq(files.visibility, "private"), inArray(files.id, input.fileIds)));
      if (found.length !== input.fileIds.length) throw notFound();
    }
    await tx.delete(catalogFiles).where(and(eq(catalogFiles.tenantId, item.tenantId), eq(catalogFiles.itemId, item.id)));
    if (input.fileIds.length) await tx.insert(catalogFiles).values(input.fileIds.map((fileId, position) =>
      ({ fileId, position, title: input.fileTitles[fileId] ?? "", tenantId: item.tenantId, itemId: item.id })));
  }
}
async function requireCatalogAssets(tx: Transaction, tenant: string, ids: string[], image = false) {
  if (!ids.length) return;
  const rows = await tx.select({ id: files.id }).from(files).where(and(eq(files.tenantId, tenant), inArray(files.id, ids),
    eq(files.status, "ready"), eq(files.visibility, "private"), eq(files.socialUpload, false),
    image ? inArray(files.mime, [...coverMimes]) : undefined)).for("share");
  if (rows.length !== ids.length) throw notFound();
}
const itemFields = (input: Draft) => {
  const { title, summary, slug, visibility, coverFileId } = input;
  // Labels belong to the course. A save without them keeps the ones stored (the original API sends none).
  const named = input.kind === "course" && input.labels ? { levelLabel: input.labels.level, sectionLabel: input.labels.section, lessonLabel: input.labels.lesson } : {};
  return { title, summary, slug, visibility, ...(coverFileId === undefined ? {} : { coverFileId }), ...named };
};

export function createCatalogItem(db: Database, user: string, tenant: string, raw: unknown) {
  return ministry(db, user, tenant, true, async (tx, scope) => {
    const input = draft.parse(raw);
    if (input.coverFileId) await requireCatalogAssets(tx, scope, [input.coverFileId], true);
    await checkCapacity(tx, scope, input.kind === "course" ? "courses" : "digitalProducts", 1);
    const [item] = await tx.insert(catalogItems).values({ ...itemFields(input), kind: input.kind, tenantId: scope, createdBy: user }).returning();
    await writeDraft(tx, item, input);
    await audit(tx, scope, user, "catalog.create", item);
    return { id: item.id, version: item.version };
  });
}
/** A published course needs a published lesson; a published download needs ready private files. */
async function requirePublishable(tx: Transaction, scope: string, id: string, kind: string) {
  if (kind === "course") {
    const [published] = await tx.select({ id: catalogLessons.id }).from(catalogLessons).where(and(
      eq(catalogLessons.tenantId, scope), eq(catalogLessons.itemId, id), eq(catalogLessons.published, true),
    )).limit(1);
    if (!published) throw invalid();
    return;
  }
  const downloads = await tx.select({ status: files.status, visibility: files.visibility }).from(catalogFiles)
    .innerJoin(files, and(eq(files.tenantId, catalogFiles.tenantId), eq(files.id, catalogFiles.fileId)))
    .where(and(eq(catalogFiles.tenantId, scope), eq(catalogFiles.itemId, id))).for("share", { of: files });
  if (!downloads.length || downloads.some((file) => file.status !== "ready" || file.visibility !== "private")) throw invalid();
}

/** Whether the item was published at any time, so learners may have progress in it. Read from the audit trail. */
export function wasEverPublished(db: Database, user: string, tenant: string, id: string) {
  return ministry(db, user, tenant, false, async (tx, scope) => {
    const [row] = await tx.select({ id: auditLogs.id }).from(auditLogs)
      .where(and(eq(auditLogs.tenantId, scope), eq(auditLogs.targetId, id), sql`${auditLogs.metadata} ->> 'state' = 'published'`)).limit(1);
    return Boolean(row);
  });
}

export async function updateCatalogItem(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  let dropped: string[] = [];
  const saved = await ministry(db, user, tenant, true, async (tx, scope) => {
    const current = await lockItem(tx, scope, id);
    const input = edit.parse(raw);
    const live = input.live === true && current.state === "published";
    if (current.version !== input.version || (current.state !== "draft" && !live)) throw conflict();
    if (current.kind !== input.draft.kind) throw invalid();
    // A published item keeps its address.
    if (live && input.draft.slug !== current.slug) throw invalid();
    if (input.draft.coverFileId) await requireCatalogAssets(tx, scope, [input.draft.coverFileId], true);
    await writeDraft(tx, current, input.draft);
    // A replaced file takes its "Look inside" pictures with it.
    if (current.kind === "download") {
      const { rows: [sample] } = await tx.execute<{ source: string | null }>(sql`select sample_source_id as source from catalog_landings where tenant_id = ${scope}::uuid and item_id = ${id}::uuid`);
      if (sample?.source && input.draft.kind === "download" && !input.draft.fileIds.includes(sample.source)) dropped = await discardSample(tx, scope, id);
    }
    const fields = itemFields(input.draft);
    if (live || fields.visibility === legacyCatalogVisibility(current.visibility)) fields.visibility = current.visibility;
    const [item] = await tx.update(catalogItems).set({ ...fields, version: current.version + 1, updatedAt: new Date() })
      .where(itemScope(scope, id)).returning();
    // What is published must still be publishable; the transaction undoes the whole save otherwise.
    if (live) await requirePublishable(tx, scope, id, current.kind);
    await audit(tx, scope, user, "catalog.edit", item);
    await refreshDiscoverListing(tx, scope, item.kind === "course" ? "course" : "product", id);
    return { id, version: item.version };
  });
  await dropObjects(dropped);
  return saved;
}
const publication = z.object({ version, visibility: z.enum(catalogPublicationVisibilities).optional(),
  coverFileId: uuid.nullable().optional() }).strict().refine(value => value.visibility !== undefined || value.coverFileId !== undefined);

export function setCatalogPublication(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  return ministry(db, user, tenant, true, async (tx, scope) => {
    const current = await lockItem(tx, scope, id);
    const input = publication.parse(raw);
    if (current.version !== input.version || current.state === "archived") throw conflict();
    if (input.coverFileId) await requireCatalogAssets(tx, scope, [input.coverFileId], true);
    const state = input.visibility === "draft" ? "draft" : current.state;
    const visibility = input.visibility === undefined || input.visibility === "draft" ? current.visibility : input.visibility;
    const [item] = await tx.update(catalogItems).set({ state, visibility, coverFileId: input.coverFileId,
      version: current.version + 1, updatedAt: new Date() }).where(itemScope(scope, id)).returning();
    await audit(tx, scope, user, "catalog.publication", item);
    await refreshDiscoverListing(tx, scope, item.kind === "course" ? "course" : "product", id);
    return { version: item.version, state: item.state, visibility: catalogView(item).publicationVisibility, coverFileId: item.coverFileId };
  });
}

export async function setCatalogState(db: Database, user: string, tenant: string, id: string, raw: unknown) {
  let dropped: string[] = [];
  const moved = await ministry(db, user, tenant, true, async (tx, scope) => {
    const current = await lockItem(tx, scope, id);
    const input = transition.parse(raw);
    if (input.version !== current.version || current.state === "archived") throw conflict();
    if (input.state === current.state) return { id, version: current.version, state: current.state };
    if (input.state === "published") {
      // A hidden item may be published (founder, 26 Nov): it is then seen only through the community shelves that show it.
      await requirePublishable(tx, scope, id, current.kind);
    }
    const [item] = await tx.update(catalogItems).set({ state: input.state, version: current.version + 1, updatedAt: new Date() })
      .where(itemScope(scope, id)).returning();
    // Archiving is how a product is taken away, so its pictures go with it.
    if (input.state === "archived" && current.kind === "download") dropped = await discardSample(tx, scope, id);
    await audit(tx, scope, user, "catalog.state", item);
    await refreshDiscoverListing(tx, scope, item.kind === "course" ? "course" : "product", id);
    return { id, version: item.version, state: item.state };
  });
  await dropObjects(dropped);
  return moved;
}
export function setCommunityProductLink(db: Database, user: string, tenant: string, communityId: string, id: string, raw: unknown, remove = false) {
  return ministry(db, user, tenant, true, async (tx, scope) => {
    if (!uuid.safeParse(communityId).success) throw notFound();
    const [community] = await tx.select({ id: communities.id }).from(communities)
      .where(and(eq(communities.tenantId, scope), eq(communities.id, communityId)));
    if (!community) throw notFound();
    const current = await lockItem(tx, scope, id);
    const position = remove ? 0 : link.parse(raw).position;
    if (remove) {
      const deleted = await tx.delete(communityProductLinks).where(and(eq(communityProductLinks.tenantId, scope),
        eq(communityProductLinks.communityId, communityId), eq(communityProductLinks.itemId, id))).returning();
      if (!deleted.length) throw notFound();
    } else {
      if (current.state !== "published") throw notFound();
      await tx.insert(communityProductLinks).values({ tenantId: scope, communityId, itemId: id, position, kind: current.kind })
        .onConflictDoUpdate({ target: [communityProductLinks.tenantId, communityProductLinks.communityId, communityProductLinks.itemId], set: { position } });
    }
    await tx.insert(auditLogs).values({ tenantId: scope, actorId: user, action: remove ? "catalog.unlink" : "catalog.link",
      targetId: id, metadata: { communityId } });
    return { linked: !remove };
  });
}
/**
 * C13/C16 owner view: the ministry's published courses and downloads, each with whether this community shows it. Links are read under the catalogue
 * staff policy, so a ministry member without catalogue rights sees every item unlinked (and cannot change it).
 */
export function listCommunityShelf(db: Database, user: string, tenant: string, communityId: string) {
  return ministry(db, user, tenant, false, async (tx, scope) => {
    if (!uuid.safeParse(communityId).success) throw notFound();
    const [community] = await tx.select({ id: communities.id }).from(communities)
      .where(and(eq(communities.tenantId, scope), eq(communities.id, communityId)));
    if (!community) throw notFound();
    const rows = await tx.select({ id: catalogItems.id, kind: catalogItems.kind, slug: catalogItems.slug, title: catalogItems.title, visibility: catalogItems.visibility,
      position: communityProductLinks.position, featured: communityProductLinks.featured })
      .from(catalogItems).leftJoin(communityProductLinks, and(eq(communityProductLinks.tenantId, catalogItems.tenantId),
        eq(communityProductLinks.itemId, catalogItems.id), eq(communityProductLinks.communityId, communityId)))
      .where(and(eq(catalogItems.tenantId, scope), eq(catalogItems.state, "published")))
      .orderBy(sql`${communityProductLinks.position} is null`, desc(communityProductLinks.featured), asc(communityProductLinks.position), asc(catalogItems.title), asc(catalogItems.id)).limit(500);
    const prices = await staffCardPrices(tx, scope, rows);
    return rows.map(({ position, featured, ...row }) => ({ ...row, ...catalogCardPrice(prices[row.id] ?? null), visibility: legacyCatalogVisibility(row.visibility), linked: position !== null, position, featured: featured === true }));
  });
}
const arrangement = z.object({ kind: z.enum(["course", "download"]), order: z.array(uuid).max(500).refine((ids) => new Set(ids).size === ids.length),
  featured: uuid.nullable() }).strict();
/**
 * C13/C16 owner order of one shelf: `order` must name exactly the items this community shows of that kind; their positions become the list order.
 * `featured` is one of them or null. At most one featured item per community and shelf (partial unique index); the old one is cleared first.
 */
export function arrangeCommunityShelf(db: Database, user: string, tenant: string, communityId: string, raw: unknown) {
  return ministry(db, user, tenant, true, async (tx, scope) => {
    if (!uuid.safeParse(communityId).success) throw notFound();
    const input = arrangement.parse(raw);
    const [community] = await tx.select({ id: communities.id }).from(communities)
      .where(and(eq(communities.tenantId, scope), eq(communities.id, communityId)));
    if (!community) throw notFound();
    const shelf = and(eq(communityProductLinks.tenantId, scope), eq(communityProductLinks.communityId, communityId), eq(communityProductLinks.kind, input.kind));
    const current = await tx.select({ id: communityProductLinks.itemId }).from(communityProductLinks).where(shelf).for("update");
    const linked = new Set(current.map((row) => row.id));
    if (input.order.length !== linked.size || input.order.some((id) => !linked.has(id))) throw conflict();
    if (input.featured !== null && !linked.has(input.featured)) throw conflict();
    await tx.update(communityProductLinks).set({ featured: false }).where(and(shelf, eq(communityProductLinks.featured, true)));
    for (const [position, itemId] of input.order.entries())
      await tx.update(communityProductLinks).set({ position, featured: itemId === input.featured }).where(and(shelf, eq(communityProductLinks.itemId, itemId)));
    await tx.insert(auditLogs).values({ tenantId: scope, actorId: user, action: "catalog.arrange", targetId: communityId,
      metadata: { kind: input.kind, featured: input.featured ?? "" } });
    return { order: input.order, featured: input.featured };
  });
}
async function access<T>(db: Database, slug: string, action: "metadata" | "enrol" | "content" | "file", user?: string, file?: string) {
  ensureEnabled();
  if (!slugSchema.safeParse(slug).success || (file && !uuid.safeParse(file).success)) throw notFound();
  const query = sql`select public.catalog_access(${slug}, ${action}, ${file ?? null}::uuid) as data`;
  const result = user
    ? await withUser(db, user, (tx) => tx.execute<{ data: T | null }>(query))
    : await db.execute<{ data: T | null }>(query);
  const data = result.rows[0]?.data;
  if (data == null) throw notFound();
  return data;
}
/** Published metadata by exact slug. A hidden item resolves only with the `user` of a community whose shelf shows it (0123). */
export async function getPublicCatalogItem(db: Database, slug: string, user?: string) {
  const { price, priceLabel, ...item } = await access<Metadata>(db, slug, "metadata", user);
  return { ...item, ...openCardPrice(price ?? null, priceLabel) };
}
/**
 * A double tap: the press that loses the insert may have started before the winner's grant, which its own clock then reads as not yet valid and
 * answers "not found". A second transaction starts after that grant. Enrolling twice changes nothing; a real "not found" is answered twice.
 */
export const enrolInCatalogItem = (db: Database, user: string, slug: string) => {
  const enrol = () => access<{ enrolled: true }>(db, slug, "enrol", user);
  return enrol().catch((error) => {
    if (error instanceof AccessError && error.status === 404) return enrol();
    throw error;
  });
};
/** The person ends their own enrolment (0389). Progress and notes stay; joining again works while the course is open to them. 404 if never joined. */
export async function leaveCourse(db: Database, user: string, slug: string) {
  ensureEnabled();
  if (!slugSchema.safeParse(slug).success) throw notFound();
  const result = await withUser(db, user, (tx) => tx.execute<{ done: boolean }>(sql`select public.catalog_leave(${slug}) as done`));
  if (!result.rows[0]?.done) throw notFound();
  return { left: true as const };
}
export const getCatalogContent = (db: Database, user: string, slug: string) => access<Content>(db, slug, "content", user);
type CatalogFile = { key: string; mime: string; size: number };
const inlineMimes = new Set<string>(FILE_MIME_TYPES);

export async function catalogDownload(db: Database, user: string, slug: string, fileId: string) {
  await access<CatalogFile>(db, slug, "file", user, fileId);
  return { url: appLink(`/api/catalog/${slug}/files/${fileId}/inline`) };
}

export async function openCatalogDownload(db: Database, user: string, slug: string, fileId: string,
  open: (key: string) => Promise<ReadableStream<Uint8Array> | null>) {
  const file = await access<CatalogFile>(db, slug, "file", user, fileId);
  if (!inlineMimes.has(file.mime)) throw notFound();
  const body = await open(file.key);
  if (!body) throw notFound();
  return new Response(body, { headers: {
    "Content-Type": file.mime, "Content-Length": String(file.size), "Content-Disposition": "inline",
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
  } });
}

// 0131 learner progress and notes. Every write goes through public.catalog_learner, which first passes catalog_access(slug, 'content'): only an
// enrolled learner with an active grant, on a published lesson of a course they can open, writes, and only their own row.
const noteBody = z.string().max(noteLimit).refine((value) => validNote(value));
async function learner(db: Database, user: string, slug: string, lesson: string, action: "complete" | "incomplete" | "note", body?: string) {
  ensureEnabled();
  if (!slugSchema.safeParse(slug).success || !uuid.safeParse(lesson).success) throw notFound();
  const result = await withUser(db, user, (tx) => tx.execute<{ data: Record<string, boolean> | null }>(
    sql`select public.catalog_learner(${slug}, ${lesson}::uuid, ${action}, ${body ?? null}) as data`));
  const data = result.rows[0]?.data;
  if (data == null) throw notFound();
  return data;
}
/** Marks one lesson complete or not complete for the signed-in learner. */
export async function setLessonComplete(db: Database, user: string, slug: string, lesson: string, raw: unknown) {
  const { completed } = z.object({ completed: z.boolean() }).strict().parse(raw);
  return learner(db, user, slug, lesson, completed ? "complete" : "incomplete") as Promise<{ completed: boolean }>;
}
/** Saves the learner's private note on one lesson; an empty note deletes it. Plain text, at most 4000 characters. */
export async function saveLessonNote(db: Database, user: string, slug: string, lesson: string, raw: unknown) {
  const { body, was } = z.object({ body: noteBody, was: noteBody.optional() }).strict().parse(raw);
  if (was === undefined) return learner(db, user, slug, lesson, "note", body) as Promise<{ saved: true }>;
  // Read and write under one lock: the same learner on two devices.
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`lesson-note:${user}:${lesson}`}, 0))`);
    const inner = tx as unknown as Database;
    const stored = (await listMyNotes(inner, user)).find((note) => note.lessonId === lesson)?.body ?? "";
    const merged = mergeSave<{ body: string }>({ body: was.trim() }, { body: body.trim() }, { body: stored.trim() });
    return learner(inner, user, slug, lesson, "note", merged.body === body.trim() ? body : stored) as Promise<{ saved: true }>;
  });
}
export type MyNote = { lessonId: string; body: string; updatedAt: string; course: { slug: string; title: string } | null; lesson: string | null };
/** The signed-in person's notes across courses, newest first. */
export async function listMyNotes(db: Database, user: string) {
  ensureEnabled();
  const result = await withUser(db, user, (tx) => tx.execute<{ data: MyNote[] | null }>(sql`select public.catalog_my_notes() as data`));
  return result.rows[0]?.data ?? [];
}
/** One of the caller's courses on My learning: published lessons, the caller's completions of them, and where to continue. */
export type MyCourse = { slug: string; title: string; summary: string; hasCover: boolean; lessons: number; completed: number; nextLesson: string | null;
  nextLessonTitle: string | null; nextLessonDurationMinutes: number | null; enrolledAt: string; lastActivity: string };
/**
 * The signed-in person's courses across ministries, most recent activity first (at most 50). Only their own active grants, and only courses the
 * catalogue would still show them (public.catalog_my_learning applies catalog_access); no draft and no one else's progress is read.
 */
export async function listMyLearning(db: Database, user: string): Promise<MyCourse[]> {
  ensureEnabled();
  const result = await withUser(db, user, (tx) => tx.execute<{ data: MyCourse[] | null }>(sql`select public.catalog_my_learning() as data`));
  return result.rows[0]?.data ?? [];
}

/** The signed-in person's own downloads and other products across ministries (0213), newest first, at most 50. Never another person's or a draft. */
export type MyPurchase = { slug: string; kind: Exclude<CatalogKind, "course">; title: string; summary: string; hasCover: boolean; enrolledAt: string };
export async function listMyPurchases(db: Database, user: string): Promise<MyPurchase[]> {
  ensureEnabled();
  const result = await withUser(db, user, (tx) => tx.execute<{ data: MyPurchase[] | null }>(sql`select public.catalog_my_purchases() as data`));
  return result.rows[0]?.data ?? [];
}
/**
 * Owners and admins: one course's enrolment and per-lesson completion counts. Counts of 1 to 4 are withheld (null) by the database and again here
 * (the shared small-group rule). No learner, row or note is ever returned.
 */
export function getCatalogProgress(db: Database, user: string, tenant: string, id: string) {
  return ministry(db, user, tenant, true, async (tx, scope) => {
    if (!uuid.safeParse(id).success) throw notFound();
    const result = await tx.execute<{ data: ProgressSummary | null }>(sql`select public.catalog_progress_summary(${scope}::uuid, ${id}::uuid) as data`);
    const data = result.rows[0]?.data;
    if (!data) throw notFound();
    return { ...data, enrolled: data.enrolled === null ? null : suppressSmall(data.enrolled),
      lessons: data.lessons.map((row) => ({ ...row, completed: row.completed === null ? null : suppressSmall(row.completed) })) };
  });
}
