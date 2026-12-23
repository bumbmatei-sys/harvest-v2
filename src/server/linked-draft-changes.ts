import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { linkedDrafts } from "../db/schema";
import { message } from "../i18n/messages";
import { draftPayload, formFromItem } from "../lib/catalog";
import { applyChanges, asParagraphs, oneLine, sameWords, sourceChanges, type DraftUndo, type SourceChange, type SourceText } from "../lib/linked-drafts";
import type { RichDoc } from "../lib/rich-text";
import { getCatalogDraft, updateCatalogItem } from "./free-catalog";
import { allowedTargets, draftOpens, fingerprint, missing, readSource } from "./linked-drafts";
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
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("use"), linkId: uuid, seen: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
  z.object({ action: z.literal("keep"), linkId: uuid, seen: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
  z.object({ action: z.literal("undo"), linkId: uuid }).strict(),
]);
const moved = () => new AccessError(409, message("Errors.thisViewIsNotAvailable"));
type Link = typeof linkedDrafts.$inferSelect;

/** The link, for a person who may make this kind of draft, can open this one and can read its source. */
async function opened(db: Database, user: string, tenant: string, linkId: string) {
  const targets = await allowedTargets(db, user, tenant);
  const [link] = await withTenant(db, user, tenant, "workspace:read", (tx) => tx.select().from(linkedDrafts)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.id, linkId))));
  if (!link || !targets.includes(link.targetKind) || !await draftOpens(db, user, tenant, link.targetKind, link.targetId, link.targetPart)) throw missing();
  return link;
}

type Plain = { type: string; content?: { type: string; text?: string; marks?: unknown[] }[]; attrs?: unknown };
/** The words of a paragraph that is only words; a formatted one is the person's own. */
const plain = (node: Plain) => node.type === "paragraph" && !node.attrs && (node.content ?? []).every((part) => part.type === "text" && !part.marks?.length)
  ? (node.content ?? []).map((part) => part.text).join("") : null;
const paragraphs = (nodes: Plain[], changes: SourceChange[]) => applyChanges<Plain>(nodes, changes,
  { textOf: plain, make: (text) => asParagraphs({ title: text, time: null, place: null, text: [text] }, 8000)[0] });
/** A title field follows the source only while it still holds the source's title. */
const retitle = (value: string, change: SourceChange | undefined, max: number) =>
  change?.old != null && sameWords(value, oneLine(change.old, max)) ? oneLine(change.now ?? "", max) || value : value;

type Draft = { version: number; before: unknown; kept: boolean[]; save: (after: unknown, version: number) => Promise<number>; after: unknown };

/** The draft as it is, what it would become, and which changes would be left alone. Null when the draft can no longer be edited. */
async function plan(db: Database, user: string, tenant: string, link: Link, changes: SourceChange[]): Promise<Draft | null> {
  const title = changes.find((change) => change.part === "title");
  if (link.targetKind === "social") {
    const deps = socialRouteDeps(), { draft } = await readDraft(db, user, tenant, link.targetId, deps);
    if (draft.status !== "draft") return null;
    const { blocks, kept } = applyChanges<string>(draft.document.content.split("\n"), changes, { textOf: (line) => line, make: (text) => text, gap: "" });
    return { version: draft.version, before: draft.document, kept, after: { ...draft.document, content: blocks.join("\n").slice(0, 3000) },
      save: async (document, version) => (await changeDraft(db, user, tenant, link.targetId, { action: "save", version, document }, deps)).draft!.version };
  }
  if (link.targetKind === "newsletter") {
    const campaign = await getNewsletter(db, user, tenant, link.targetId);
    if (!["draft", "reviewed"].includes(campaign.state)) return null;
    const { name, subject, preheader, senderId, replyToId, selection, content } = campaign;
    const before = { name, subject, preheader, senderId, replyToId, selection, content };
    const body = changes.filter((change) => change.part !== "title");
    const left = body.map(() => true);
    const document = content as { blocks: { type: string; doc?: { type: "doc"; content: Plain[] } }[] };
    const blocks = document.blocks.map((block) => {
      if (block.type !== "text" || !block.doc) return block;
      // Each change goes into the one text block that still has the old words; a new line goes into the block with the line it follows.
      const mine = body.map((change, index) => ({ change, index })).filter(({ change, index }) => left[index]
        && block.doc!.content.some((node) => { const line = plain(node); const words = change.old ?? change.after; return line !== null && words !== null && sameWords(line, words); }));
      if (!mine.length) return block;
      const done = paragraphs(block.doc.content, mine.map(({ change }) => change));
      mine.forEach(({ index }, position) => { left[index] = done.kept[position]; });
      return { ...block, doc: { ...block.doc, content: done.blocks } };
    });
    const titleKept = !!title && retitle(subject, title, 150) === subject && retitle(name, title, 100) === name;
    let index = 0;
    const kept = changes.map((change) => change.part === "title" ? titleKept : left[index++]);
    return { version: campaign.version, before, kept, after: { ...before, name: retitle(name, title, 100), subject: retitle(subject, title, 150), content: { ...document, blocks } },
      save: async (values, version) => (await writeCampaign(db, user, tenant, { ...(values as typeof before), version }, link.targetId)).version };
  }
  const item = await getCatalogDraft(db, user, tenant, link.targetId);
  if (item.kind !== "course" || !("lessons" in item) || item.state !== "draft") return null;
  const form = formFromItem(item as Parameters<typeof formFromItem>[0]);
  const at = item.lessons.findIndex((lesson) => lesson.id === link.targetPart);
  if (at < 0) return null;
  const before = draftPayload("course", form);
  const lesson = form.lessons[at], body = lesson.body as { type: "doc"; content?: Plain[] };
  const done = paragraphs(body.content ?? [], changes.filter((change) => change.part !== "title"));
  const titleKept = !!title && retitle(lesson.title, title, 120) === lesson.title && retitle(form.title, title, 120) === form.title;
  let index = 0;
  const kept = changes.map((change) => change.part === "title" ? titleKept : done.kept[index++]);
  form.lessons[at] = { ...lesson, title: retitle(lesson.title, title, 120), body: { ...body, content: done.blocks } as RichDoc };
  form.title = retitle(form.title, title, 120);
  return { version: item.version, before, kept, after: draftPayload("course", form),
    save: async (draft, version) => (await updateCatalogItem(db, user, tenant, link.targetId, { version, draft })).version };
}

async function compare(db: Database, user: string, tenant: string, link: Link) {
  const now = await readSource(db, user, tenant, { kind: link.sourceKind, id: link.sourceId });
  const words: SourceText = { title: now.title, time: now.time, place: now.place, text: now.text };
  return { words, version: now.version, seen: fingerprint(now), changes: sourceChanges(link.sourceText, words) };
}

export async function sourceChange(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace), { linkId } = z.object({ linkId: uuid }).strict().parse(raw);
  const link = await opened(db, user, tenant, linkId);
  const { seen, changes } = await compare(db, user, tenant, link);
  const draft = await plan(db, user, tenant, link, changes);
  return { seen, editable: !!draft, changes: changes.map(({ part, old, now }, index) => ({ part, old, now, edited: !!draft?.kept[index] })) };
}

export async function changeLinkedDraft(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace), request = input.parse(raw);
  const link = await opened(db, user, tenant, request.linkId);
  const remember = (values: Partial<typeof linkedDrafts.$inferInsert>) => withTenant(db, user, tenant, "workspace:read", (tx) => tx.update(linkedDrafts).set(values)
    .where(and(eq(linkedDrafts.tenantId, tenant), eq(linkedDrafts.id, link.id))));
  const memory: DraftUndo = { sourceHash: link.sourceHash, sourceText: link.sourceText, sourceVersion: link.sourceVersion, keptHash: link.keptHash };
  if (request.action === "undo") {
    const undo = link.undo;
    if (!undo) throw moved();
    if (undo.draft) {
      const draft = await plan(db, user, tenant, link, []);
      // Words typed since are never written over.
      if (!draft || draft.version !== undo.draft.version) throw moved();
      await draft.save(undo.draft.before, draft.version);
    }
    await remember({ sourceHash: undo.sourceHash, sourceText: undo.sourceText, sourceVersion: undo.sourceVersion, keptHash: undo.keptHash, undo: null });
    return { done: "undo" as const };
  }
  const current = await compare(db, user, tenant, link);
  if (current.seen !== request.seen) throw moved();
  if (request.action === "keep") {
    await remember({ keptHash: current.seen, undo: memory });
    return { done: "keep" as const };
  }
  const draft = await plan(db, user, tenant, link, current.changes);
  if (!draft) throw moved();
  const version = await draft.save(draft.after, draft.version);
  await remember({ sourceHash: current.seen, sourceText: current.words, sourceVersion: current.version, keptHash: null,
    undo: { ...memory, draft: { version, before: draft.before } } });
  return { done: "use" as const };
}
