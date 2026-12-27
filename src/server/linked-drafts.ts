import { createHash, randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { communities, communityMemberships, docPages, linkedDrafts } from "../db/schema";
import { message } from "../i18n/messages";
import { draftPayload, formFromItem, newLesson } from "../lib/catalog";
import { articleBlocksText, isArticleBlocksEnvelope } from "../lib/article-blocks";
import { docText, sanitizeDocContent, type DocContent, type DocNode } from "../lib/docs";
import { blankDocument } from "../lib/email/templates";
import { asParagraphs, asText, draftSources, draftTargets, maxLines, oneLine, targetFits, type DraftOrigin, type DraftSource, type DraftTarget, type Line, type MadeDraft, type NowLine, type SourceText } from "../lib/linked-drafts";
import { blogEnabled } from "./blog-mode";
import { slugFromTitle } from "../lib/blog";
import type { RichDoc } from "../lib/rich-text";
import { createBlogPost, getBlogPost } from "./blog";
import { communitiesEnabled } from "./communities-mode";
import { getCampaign } from "./campaigns";
import { createDocInTenant } from "./docs";
import { docsEnabled, loadDoc, requireDocsEnabled } from "./docs-access";
import { getEvent } from "./events";
import { createCatalogItem, getCatalogDraft, listCatalog, updateCatalogItem } from "./free-catalog";
import { newsletterEnabled } from "./newsletter";
import { getBrandKit } from "./newsletter-campaigns/brand-kit";
import { getCampaign as getNewsletter, writeCampaign } from "./newsletter-campaigns/campaigns";
import { AccessError } from "./permissions";
import { getEventPublicPage } from "./public-events";
import { readDraft, saveDraft } from "./social/drafts";
import { socialRouteDeps } from "./social-publish-gate";
import { withTenant } from "./tenancy";

/**
 * Drafts made from another record (0329). The draft is created through the module that owns it, so that module's switch, permission and limits apply,
 * and the source is read with the same person's own access. The link remembers the source and a fingerprint of its words. Nothing here sends,
 * publishes or edits a draft later.
 */
const uuid = z.uuid();
const createInput = z.object({ source: z.enum(draftSources), sourceId: uuid, target: z.enum(draftTargets),
  /** Lesson only: the draft course that gets the lesson; a new course without it. */ courseId: uuid.optional(), requestId: uuid }).strict();
export const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
/** The person may not use this module here, or it is switched off: the same as not there. */
export const closed = (error: unknown) => error instanceof AccessError && [400, 403, 404].includes(error.status);

export type Source = { kind: DraftSource; id: string };
/** `placeHidden`: the record has a place that is not public, so it is left out. */
type Read = SourceText & { version: number | null; href: string; placeHidden?: boolean };
/** Fingerprints are bound to the ministry: the same words elsewhere give another one. No words are kept. */
export const hashLine = (tenant: string, line: string) => createHash("sha256").update(`linked-draft\n${tenant}\n${line}`).digest("hex");
export function sourceLines(tenant: string, source: SourceText): NowLine[] {
  const line = (part: NowLine["part"], text: string) => ({ part, text, hash: hashLine(tenant, text) });
  return [line("title", source.title), ...(source.time ? [line("time", source.time)] : []), ...(source.place ? [line("place", source.place)] : []),
    ...source.text.map((text) => line("text", text))].slice(0, maxLines);
}
export const fingerprint = (tenant: string, source: SourceText) => hashLine(tenant, JSON.stringify(sourceLines(tenant, source).map((line) => [line.part, line.hash])));
/** What the link keeps: each line with the forms it takes in a draft. `post` is a social draft's text, whose last line may be cut to fit. */
export function rememberedLines(tenant: string, source: SourceText, post?: string): Line[] {
  const last = post?.split("\n").filter((line) => line.trim()).at(-1);
  return sourceLines(tenant, source).map(({ part, text, hash }) => {
    const also = new Set(part === "title" ? [oneLine(text, 100), oneLine(text, 120), oneLine(text, 150)] : []);
    for (const block of asParagraphs({ title: text, time: null, place: null, text: [text] }, 100_000)) also.add(block.content[0].text);
    if (last?.endsWith("…") && text.startsWith(last.slice(0, -1).trimEnd())) also.add(last);
    also.delete(text);
    return { part, hash, ...(also.size ? { also: [...also].map((form) => hashLine(tenant, form)) } : {}) };
  });
}
/** Changed since the draft was made, and not waved away with "Keep my draft". */
const changedSince = (row: { sourceHash: string; keptHash: string | null }, now: string) => now !== row.sourceHash && now !== row.keptHash;
const lines = (...values: (string | null | undefined)[]) => values.flatMap((value) => (value ?? "").split(/\n+/)).map((value) => value.trim()).filter(Boolean);
/** A mention is carried as the plain name: an "@" in a post would address someone else. */
const named = (node: DocNode): DocNode => node.type === "mention" ? { type: "text", text: String(node.attrs?.label ?? "") } : node.content ? { ...node, content: node.content.map(named) } : node;
const blocks = (content: DocContent) => lines(...(content.content ?? []).map((node) => docText(named(node))));

export async function readSource(db: Database, user: string, tenant: string, source: Source): Promise<Read> {
  const root = `/workspaces/${tenant}`;
  if (source.kind === "article") {
    const { post } = await getBlogPost(db, user, tenant, source.id);
    const bodyLines = isArticleBlocksEnvelope(post.body) ? lines(articleBlocksText(post.body.doc)) : blocks(post.body);
    return { title: post.title, time: null, place: null, text: lines(post.excerpt, ...bodyLines), version: post.version, href: `${root}/blog/${source.id}` };
  }
  if (source.kind === "event") {
    const event = await getEvent(db, user, tenant, source.id);
    const when = new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "short", timeZone: event.timeZone }).format(new Date(event.startsAt));
    const location = lines(event.location).join(" ") || null;
    // A place goes into a draft only when the event is listed publicly with its place shown: a draft is made to be read outside.
    const shown = !!location && await getEventPublicPage(db, user, tenant, source.id).then((page) => page.listed && page.showLocation,
      (error) => { if (closed(error)) return false; throw error; });
    return { title: event.title, time: when, place: shown ? location : null, placeHidden: !!location && !shown, text: lines(event.description),
      version: event.version, href: `${root}/events/${source.id}` };
  }
  if (source.kind === "project") {
    const project = await getCampaign(db, user, tenant, source.id);
    return { title: project.name, time: [project.startDate, project.endDate].filter(Boolean).join(" – ") || null,
      place: [project.cityRegion, project.country].filter(Boolean).join(", ") || null, text: lines(project.description, project.mission), version: null, href: `${root}/campaigns/${source.id}` };
  }
  // A document (a sermon, say) is read whole: someone who only has one shared page of it cannot make a draft of it.
  requireDocsEnabled();
  return withTenant(db, user, tenant, "docs:read", async (tx, tenantId, role) => {
    const { row } = await loadDoc(tx, tenantId, source.id, user, role);
    const pages = await tx.select({ title: docPages.title, content: docPages.content }).from(docPages)
      .where(and(eq(docPages.tenantId, tenantId), eq(docPages.docId, row.id), isNull(docPages.archivedAt)))
      .orderBy(asc(docPages.position), asc(docPages.createdAt), asc(docPages.id)).limit(50);
    const paragraphs = pages.flatMap((page, index) => [...(index && page.title ? [page.title] : []), ...blocks(sanitizeDocContent(page.content))]);
    return { title: row.title || pages[0]?.title || "", time: null, place: null, text: lines(...paragraphs), version: row.version, href: `${root}/docs/${row.id}` };
  });
}

/** Creates the draft in its own module and answers where it is. */
async function make(db: Database, user: string, tenant: string, target: DraftTarget, source: SourceText, courseId?: string) {
  const name = oneLine(source.title, 100) || "Draft";
  if (target === "social") {
    const { draft } = await saveDraft(db, user, tenant, { type: "post", content: asText(source, 3000), connectionIds: [] }, socialRouteDeps());
    return { id: draft.id, part: null, post: draft.document.content };
  }
  if (target === "newsletter") {
    // The editor's own email document with the ministry's brand: a blank one, with the source's words under its greeting.
    const { kit } = await getBrandKit(db, user, tenant);
    const blank = blankDocument(kit);
    const content = { ...blank, blocks: blank.blocks.map((block) => block.type === "text"
      ? { ...block, doc: { type: "doc" as const, content: [...block.doc.content.filter((node) => "content" in node && (node.content?.length ?? 0) > 0), ...asParagraphs(source, 60_000)] } } : block) };
    const campaign = await writeCampaign(db, user, tenant, { name, subject: oneLine(name, 150), selection: {}, content });
    return { id: campaign.id, part: null };
  }
  if (target === "article") {
    const post = await createBlogPost(db, user, tenant, { title: oneLine(source.title, 120) || "Draft", body: { type: "doc", content: asParagraphs(source, 24_000) } as DocContent, source: "linked" });
    return { id: post.id, part: null };
  }
  if (target === "workbook" || target === "report") {
    requireDocsEnabled();
    const heading = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
    const words = asParagraphs(source, 60_000);
    // A report starts with the usual parts, the source's words under the first; a workbook is the teaching with room to write after it.
    const content = target === "report"
      ? [heading(message("AutomaticSteps.made.reportHeadings.happened")), ...words, ...(["people", "money", "next"] as const).flatMap((part) => [heading(message(`AutomaticSteps.made.reportHeadings.${part}`)), { type: "paragraph" }])]
      : [...words, heading(message("LinkedDrafts.made.notes")), { type: "paragraph" }];
    const title = message(`LinkedDrafts.made.${target}`, { title: oneLine(source.title, 120) || "Draft" }).slice(0, 200);
    return withTenant(db, user, tenant, "docs:write", async (tx, tenantId) => {
      const doc = await createDocInTenant(tx, user, tenantId, { title, content: { type: "doc", content } as DocContent });
      return { id: doc.id, part: null };
    });
  }
  const body = { type: "doc", content: asParagraphs(source, 24_000) } as RichDoc;
  const title = oneLine(source.title, 120) || "Draft";
  if (!courseId) {
    // An address that reads like the title, made unique.
    const words = slugFromTitle(title).slice(0, 48).replace(/-+$/, ""), slug = `${words || "lesson"}-${randomUUID().slice(0, 6)}`;
    const course = await createCatalogItem(db, user, tenant, { kind: "course", title, slug, lessons: [{ title, body, published: false }] });
    const made = await getCatalogDraft(db, user, tenant, course.id);
    return { id: course.id, part: "lessons" in made ? made.lessons[0]?.id ?? null : null };
  }
  const item = await getCatalogDraft(db, user, tenant, courseId);
  if (item.kind !== "course" || !("lessons" in item)) throw missing();
  // The course is saved as its editor would save it, with one more lesson at the end, unpublished.
  const form = formFromItem(item as Parameters<typeof formFromItem>[0]);
  form.lessons.push({ ...newLesson(), title, body, section: form.sections.at(-1)?.key ?? "" });
  await updateCatalogItem(db, user, tenant, courseId, { version: item.version, draft: draftPayload("course", form) });
  const after = await getCatalogDraft(db, user, tenant, courseId);
  const before = new Set(item.lessons.map((lesson) => lesson.id));
  return { id: courseId, part: "lessons" in after ? after.lessons.find((lesson) => !before.has(lesson.id))?.id ?? null : null };
}

export const href = (tenant: string, target: DraftTarget, id: string) => `/workspaces/${tenant}/${{ social: `social/compose?draft=${id}`, newsletter: `newsletter/campaigns/${id}`, lesson: `products/${id}?step=content`,
  article: `blog/${id}`, workbook: `docs/${id}`, report: `docs/${id}` }[target]}`;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** A claim left behind by a request that never finished. */
const claimStaleAfter = 120_000;

export async function createLinkedDraft(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace), input = createInput.parse(raw);
  const source: Source = { kind: input.source, id: input.sourceId };
  if (!targetFits(source.kind, input.target)) throw missing();
  const text = await readSource(db, user, tenant, source);
  const inside = <T>(run: (tx: Transaction) => Promise<T>) => withTenant(db, user, tenant, "workspace:read", run);
  const request = and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.requestId, input.requestId));
  const answer = (target: DraftTarget, id: string) => ({ target, href: href(tenant, target, id) });
  // The request is claimed before anything is made, so two arriving at once make one draft. A repeat answers with the draft already made.
  let claim: string | undefined;
  for (let attempt = 0; !claim; attempt++) {
    const [row] = await inside((tx) => tx.insert(linkedDrafts).values({ tenantId: tenant, sourceKind: source.kind, sourceId: source.id,
      sourceVersion: text.version, sourceHash: fingerprint(tenant, text), lines: rememberedLines(tenant, text), targetKind: input.target, requestId: input.requestId })
      .onConflictDoNothing().returning({ id: linkedDrafts.id }));
    if (row) { claim = row.id; break; }
    const [other] = await inside((tx) => tx.select().from(linkedDrafts).where(request));
    if (other?.targetId) return answer(other.targetKind, other.targetId);
    if (other && Date.now() - other.createdAt.getTime() > claimStaleAfter) await inside((tx) => tx.delete(linkedDrafts).where(and(request, isNull(linkedDrafts.targetId))));
    else if (attempt >= 40) throw new AccessError(409, message("Errors.thisViewIsNotAvailable"));
    else if (other) await sleep(250);
  }
  const mine = and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.id, claim));
  let made: Awaited<ReturnType<typeof make>>;
  try { made = await make(db, user, tenant, input.target, text, input.courseId); }
  catch (error) { await inside((tx) => tx.delete(linkedDrafts).where(mine)); throw error; }
  await inside((tx) => tx.update(linkedDrafts).set({ targetId: made.id, targetPart: made.part, lines: rememberedLines(tenant, text, "post" in made ? made.post : undefined) }).where(mine));
  return answer(input.target, made.id);
}

const targetPermission = { social: "social:schedule", newsletter: "newsletter:campaigns", article: "blog:manage", workbook: "docs:write", report: "docs:write" } as const;
/** What this person may make here, by each module's own switch and permission. Nobody who may make nothing learns anything about drafts. */
export async function allowedTargets(db: Database, user: string, tenant: string): Promise<DraftTarget[]> {
  const probe = async (target: DraftTarget) => {
    try {
      if (target === "lesson") return await draftCourses(db, user, tenant) !== null ? target : null;
      if (target === "social" && !socialRouteDeps().enabled) return null;
      if (target === "newsletter" && !newsletterEnabled()) return null;
      if (target === "article" && !blogEnabled()) return null;
      if ((target === "workbook" || target === "report") && !docsEnabled()) return null;
      await withTenant(db, user, tenant, targetPermission[target], async () => null);
      return target;
    } catch (error) { if (closed(error)) return null; throw error; }
  };
  const found: DraftTarget[] = [];
  for (const target of draftTargets) { const allowed = await probe(target); if (allowed) found.push(allowed); }
  if (!found.length) throw missing();
  return found;
}

/** Whether this person can open the draft. */
export async function draftOpens(db: Database, user: string, tenant: string, target: DraftTarget, id: string, part: string | null) {
  try {
    if (target === "social") await readDraft(db, user, tenant, id, socialRouteDeps());
    else if (target === "newsletter") await getNewsletter(db, user, tenant, id);
    else if (target === "article") await getBlogPost(db, user, tenant, id);
    else if (target === "workbook" || target === "report") {
      requireDocsEnabled();
      await withTenant(db, user, tenant, "docs:read", (tx, tenantId, role) => loadDoc(tx, tenantId, id, user, role));
    }
    else {
      const item = await getCatalogDraft(db, user, tenant, id);
      if (!("lessons" in item) || (part && !item.lessons.some((lesson) => lesson.id === part))) return false;
    }
    return true;
  } catch (error) { if (closed(error)) return false; throw error; }
}

/** The draft courses a lesson can be added to; null when this person may not change courses. */
async function draftCourses(db: Database, user: string, tenant: string) {
  try {
    await withTenant(db, user, tenant, "catalog:manage", async () => null);
    const items = await listCatalog(db, user, tenant, null, "course");
    return items.filter((item) => item.state === "draft").map((item) => ({ id: item.id, title: item.title }));
  } catch (error) { if (closed(error)) return null; throw error; }
}

/** The ministry's published communities this person belongs to: where a discussion can be started from a record. */
async function ownCommunities(db: Database, user: string, tenant: string) {
  if (!communitiesEnabled()) return [];
  return withTenant(db, user, tenant, "workspace:read", (tx, tenantId) => tx.select({ slug: communities.slug, name: communities.name }).from(communities)
    .innerJoin(communityMemberships, and(eq(communityMemberships.tenantId, communities.tenantId), eq(communityMemberships.communityId, communities.id)))
    .where(and(eq(communities.tenantId, tenantId), eq(communities.status, "published"), eq(communityMemberships.userId, user), eq(communityMemberships.status, "active")))
    .orderBy(asc(communities.name)).limit(20));
}

/** A record's words as the start of a community post, for a person who can read the record; null otherwise. */
export async function discussionSeed(db: Database, user: string, tenant: string, source: Source) {
  try {
    const text = await readSource(db, user, tenant, source);
    return { title: oneLine(text.title, 200), body: { type: "doc", content: asParagraphs(text, 16_000) } as RichDoc };
  } catch (error) { if (closed(error)) return null; throw error; }
}

/** The drafts made from a source, for a person who can read that source: only those they can open. */
export async function draftsFrom(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace);
  const input = z.object({ source: z.enum(draftSources), sourceId: uuid }).strict().parse(raw);
  const source: Source = { kind: input.source, id: input.sourceId };
  const targets = (await allowedTargets(db, user, tenant)).filter((target) => targetFits(source.kind, target));
  const text = await readSource(db, user, tenant, source), now = fingerprint(tenant, text);
  const rows = await withTenant(db, user, tenant, "workspace:read", (tx) => tx.select().from(linkedDrafts)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.sourceKind, source.kind), eq(linkedDrafts.sourceId, source.id), isNotNull(linkedDrafts.targetId)))
    .orderBy(desc(linkedDrafts.createdAt), desc(linkedDrafts.id)).limit(20));
  const drafts: MadeDraft[] = [];
  for (const row of rows) {
    if (!await draftOpens(db, user, tenant, row.targetKind, row.targetId!, row.targetPart)) continue;
    drafts.push({ id: row.id, target: row.targetKind, href: href(tenant, row.targetKind, row.targetId!), createdAt: row.createdAt.toISOString(), changed: changedSince(row, now) });
  }
  return { drafts, targets, communities: await ownCommunities(db, user, tenant), placeHidden: !!text.placeHidden, courses: targets.includes("lesson") ? await draftCourses(db, user, tenant) ?? [] : [] };
}

/** Where a draft came from, for a person who can open it. A source they may not read, or that is gone, is left out without a name. */
export async function draftOrigins(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace);
  const input = z.object({ target: z.enum(draftTargets), targetId: uuid }).strict().parse(raw);
  // Only for someone who may make this kind of draft here; anything else reads as not there.
  if (!(await allowedTargets(db, user, tenant)).includes(input.target)) throw missing();
  const rows = await withTenant(db, user, tenant, "workspace:read", (tx) => tx.select().from(linkedDrafts)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.targetId, input.targetId), eq(linkedDrafts.targetKind, input.target)))
    .orderBy(desc(linkedDrafts.createdAt), desc(linkedDrafts.id)).limit(20));
  const origins: DraftOrigin[] = [];
  for (const row of rows) {
    if (!await draftOpens(db, user, tenant, row.targetKind, row.targetId!, row.targetPart)) continue;
    try {
      const text = await readSource(db, user, tenant, { kind: row.sourceKind, id: row.sourceId });
      origins.push({ id: row.id, source: row.sourceKind, title: text.title, href: text.href, createdAt: row.createdAt.toISOString(), changed: changedSince(row, fingerprint(tenant, text)) });
    } catch (error) { if (!closed(error)) throw error; }
  }
  return { origins };
}
