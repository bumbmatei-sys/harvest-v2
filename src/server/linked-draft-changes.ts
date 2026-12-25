import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { linkedDrafts } from "../db/schema";
import { message } from "../i18n/messages";
import { draftPayload, formFromItem } from "../lib/catalog";
import { applyChanges, asParagraphs, changeParts, maxLines, oneLine, sourceChanges, type SourceChange } from "../lib/linked-drafts";
import type { RichDoc } from "../lib/rich-text";
import { getCatalogDraft, updateCatalogItem } from "./free-catalog";
import { allowedTargets, draftOpens, fingerprint, hashLine, missing, readSource, rememberedLines, sourceLines } from "./linked-drafts";
import { getCampaign as getNewsletter, writeCampaign } from "./newsletter-campaigns/campaigns";
import { AccessError } from "./permissions";
import { changeDraft, readDraft } from "./social/drafts";
import { socialRouteDeps } from "./social-publish-gate";
import { withTenant } from "./tenancy";

/**
 * "Source changed" (0329): what is different, and the person's choice. The new words go only where the draft still has the old ones, through the
 * draft's own module with its permission and version check. Nothing changes by itself, and one Undo puts it back unless the draft was edited since.
 */
const uuid = z.uuid();
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const lines = z.array(z.object({ part: z.enum(changeParts), hash, also: z.array(hash).max(6).optional() }).strict()).max(maxLines);
/** What "Undo" puts back, held by the browser: the link's fingerprints and, after new words were used, the draft as it was with the version it must still have. */
const undoInput = z.object({
  link: z.object({ sourceHash: hash, lines, sourceVersion: z.number().int().nullable(), keptHash: hash.nullable() }).strict(),
  draft: z.object({ version: z.number().int(), before: z.unknown() }).strict().optional(),
}).strict();
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("use"), linkId: uuid, seen: hash }).strict(),
  z.object({ action: z.literal("keep"), linkId: uuid, seen: hash }).strict(),
  z.object({ action: z.literal("undo"), linkId: uuid, undo: undoInput }).strict(),
]);
const moved = () => new AccessError(409, message("Errors.thisViewIsNotAvailable"));
type Link = typeof linkedDrafts.$inferSelect & { targetId: string };

/** The link, for a person who may make this kind of draft, can open this one and can read its source. */
async function opened(db: Database, user: string, tenant: string, linkId: string): Promise<Link> {
  const targets = await allowedTargets(db, user, tenant);
  const [link] = await withTenant(db, user, tenant, "workspace:read", (tx) => tx.select().from(linkedDrafts)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.id, linkId))));
  if (!link?.targetId || !targets.includes(link.targetKind) || !await draftOpens(db, user, tenant, link.targetKind, link.targetId, link.targetPart)) throw missing();
  return link as Link;
}

type Plain = { type: string; content?: { type: string; text?: string; marks?: unknown[] }[]; attrs?: unknown };
/** The words of a paragraph that is only words; a formatted one is the person's own. */
const plain = (node: Plain) => node.type === "paragraph" && !node.attrs && (node.content ?? []).every((part) => part.type === "text" && !part.marks?.length)
  ? (node.content ?? []).map((part) => part.text).join("") : null;
type Match = (line: string, old: string[]) => boolean;
const paragraphs = (nodes: Plain[], changes: SourceChange[], isOld: Match) => applyChanges<Plain>(nodes, changes,
  { textOf: plain, make: (text) => asParagraphs({ title: text, time: null, place: null, text: [text] }, 8000)[0], isOld });
/** A title field follows the source only while it still holds the source's title. */
const retitle = (value: string, change: SourceChange | undefined, max: number, isOld: Match) =>
  change?.old && isOld(value, change.old) ? oneLine(change.now ?? "", max) || value : value;

/** `found`: for each change, the draft's own words that are still the old ones; nothing else of the old source is known. */
type Draft = { version: number; before: unknown; kept: boolean[]; found: (string | null)[]; save: (after: unknown, version: number) => Promise<number>; after: unknown };

/** The draft as it is, what it would become, and which changes would be left alone. Null when the draft can no longer be edited. */
async function plan(db: Database, user: string, tenant: string, link: Link, changes: SourceChange[]): Promise<Draft | null> {
  const title = changes.find((change) => change.part === "title");
  const isOld: Match = (line, old) => old.includes(hashLine(tenant, line));
  const still = (value: string) => (title?.old && isOld(value, title.old) ? value : null);
  if (link.targetKind === "social") {
    const deps = socialRouteDeps(), { draft } = await readDraft(db, user, tenant, link.targetId, deps);
    if (draft.status !== "draft") return null;
    const { blocks, kept, found } = applyChanges<string>(draft.document.content.split("\n"), changes, { textOf: (line) => line, make: (text) => text, isOld, gap: "" });
    return { version: draft.version, before: draft.document, kept, found, after: { ...draft.document, content: blocks.join("\n") },
      save: async (document, version) => (await changeDraft(db, user, tenant, link.targetId, { action: "save", version, document }, deps)).draft!.version };
  }
  if (link.targetKind === "newsletter") {
    const campaign = await getNewsletter(db, user, tenant, link.targetId);
    if (!["draft", "reviewed"].includes(campaign.state)) return null;
    const { name, subject, preheader, senderId, replyToId, selection, content } = campaign;
    const before = { name, subject, preheader, senderId, replyToId, selection, content };
    const body = changes.filter((change) => change.part !== "title");
    const left = body.map(() => true), was: (string | null)[] = body.map(() => null);
    const document = content as { blocks: { type: string; doc?: { type: "doc"; content: Plain[] } }[] };
    const blocks = document.blocks.map((block) => {
      if (block.type !== "text" || !block.doc) return block;
      // Each change goes into the one text block that still has the old words; a new line goes into the block with the line it follows.
      const mine = body.map((change, index) => ({ change, index })).filter(({ change, index }) => left[index]
        && block.doc!.content.some((node) => { const line = plain(node); return line !== null && (change.old ? isOld(line, change.old) : line === change.after); }));
      if (!mine.length) return block;
      const done = paragraphs(block.doc.content, mine.map(({ change }) => change), isOld);
      mine.forEach(({ index }, position) => { left[index] = done.kept[position]; was[index] = done.found[position]; });
      return { ...block, doc: { ...block.doc, content: done.blocks } };
    });
    const titleFound = still(subject) ?? still(name);
    let index = 0, at = 0;
    const kept = changes.map((change) => change.part === "title" ? titleFound === null : left[index++]);
    const found = changes.map((change) => change.part === "title" ? titleFound : was[at++]);
    return { version: campaign.version, before, kept, found, after: { ...before, name: retitle(name, title, 100, isOld), subject: retitle(subject, title, 150, isOld), content: { ...document, blocks } },
      save: async (values, version) => (await writeCampaign(db, user, tenant, { ...(values as typeof before), version }, link.targetId)).version };
  }
  // An article or a document is written on by hand from the start: the differences are shown, nothing is put into it.
  if (link.targetKind !== "lesson") return null;
  const item = await getCatalogDraft(db, user, tenant, link.targetId);
  if (item.kind !== "course" || !("lessons" in item) || item.state !== "draft") return null;
  const form = formFromItem(item as Parameters<typeof formFromItem>[0]);
  const at = item.lessons.findIndex((lesson) => lesson.id === link.targetPart);
  if (at < 0) return null;
  const before = draftPayload("course", form);
  const lesson = form.lessons[at], body = lesson.body as { type: "doc"; content?: Plain[] };
  const done = paragraphs(body.content ?? [], changes.filter((change) => change.part !== "title"), isOld);
  const titleFound = still(lesson.title) ?? still(form.title);
  let index = 0, next = 0;
  const kept = changes.map((change) => change.part === "title" ? titleFound === null : done.kept[index++]);
  const found = changes.map((change) => change.part === "title" ? titleFound : done.found[next++]);
  form.lessons[at] = { ...lesson, title: retitle(lesson.title, title, 120, isOld), body: { ...body, content: done.blocks } as RichDoc };
  form.title = retitle(form.title, title, 120, isOld);
  return { version: item.version, before, kept, found, after: draftPayload("course", form),
    save: async (draft, version) => (await updateCatalogItem(db, user, tenant, link.targetId, { version, draft })).version };
}

async function compare(db: Database, user: string, tenant: string, link: Link) {
  const now = await readSource(db, user, tenant, { kind: link.sourceKind, id: link.sourceId });
  return { words: now, version: now.version, seen: fingerprint(tenant, now), placeHidden: !!now.placeHidden, changes: sourceChanges(link.lines, sourceLines(tenant, now)) };
}

export async function sourceChange(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace), { linkId } = z.object({ linkId: uuid }).strict().parse(raw);
  const link = await opened(db, user, tenant, linkId);
  const { seen, changes, placeHidden } = await compare(db, user, tenant, link);
  const draft = await plan(db, user, tenant, link, changes);
  const shown = changes.map(({ part, now }, index) => ({ part, old: draft?.found[index] ?? null, now, edited: !!draft?.kept[index] }));
  // A removed line the draft no longer has leaves nothing to show.
  return { source: link.sourceKind, seen, editable: !!draft, placeHidden, changes: shown.filter((change) => change.old !== null || change.now !== null) };
}

export async function changeLinkedDraft(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace), request = input.parse(raw);
  const link = await opened(db, user, tenant, request.linkId);
  const remember = (values: Partial<typeof linkedDrafts.$inferInsert>) => withTenant(db, user, tenant, "workspace:read", (tx) => tx.update(linkedDrafts).set(values)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.id, link.id))));
  const memory = { sourceHash: link.sourceHash, lines: link.lines, sourceVersion: link.sourceVersion, keptHash: link.keptHash };
  if (request.action === "undo") {
    const { undo } = request;
    if (undo.draft) {
      const draft = await plan(db, user, tenant, link, []);
      // Words typed since are never written over. The previous draft goes back through its module's own save, which checks it like any other.
      if (!draft || draft.version !== undo.draft.version) throw moved();
      await draft.save(undo.draft.before, draft.version);
    }
    await remember(undo.link);
    return { done: "undo" as const, undo: undefined };
  }
  const current = await compare(db, user, tenant, link);
  if (current.seen !== request.seen) throw moved();
  if (request.action === "keep") {
    await remember({ keptHash: current.seen });
    return { done: "keep" as const, undo: { link: memory } };
  }
  const draft = await plan(db, user, tenant, link, current.changes);
  if (!draft) throw moved();
  const version = await draft.save(draft.after, draft.version);
  await remember({ sourceHash: current.seen, lines: rememberedLines(tenant, current.words, link.targetKind === "social" ? (draft.after as { content: string }).content : undefined),
    sourceVersion: current.version, keptHash: null });
  return { done: "use" as const, undo: { link: memory, draft: { version, before: draft.before } } };
}
