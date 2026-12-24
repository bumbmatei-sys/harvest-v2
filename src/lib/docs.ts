// Pure Docs rules shared by the server and the editor: content shape, sanitiser, page styles, stats, tree helpers. No imports from the server or the database.
import { z } from "zod";
import { docHighlightColors, docTextColors } from "./theme-registry";

export type DocNode = { type: string; attrs?: Record<string, unknown>; content?: DocNode[]; marks?: { type: string; attrs?: Record<string, unknown> }[]; text?: string };
export type DocContent = { type: "doc"; content?: DocNode[] };

export const docLimits = { contentBytes: 512 * 1024, depth: 24, nodes: 20_000, text: 20_000, folderName: 80, title: 200, folderDepth: 8, pageDepth: 6, pagesPerDoc: 200, docsPerMinistry: 5_000, foldersPerMinistry: 1_000 } as const;
export const emptyContent = (): DocContent => ({ type: "doc", content: [{ type: "paragraph" }] });
/** Plain text typed in a short form, as a page: one paragraph per line. */
export const paragraphs = (text: string): DocContent => ({ type: "doc", content: text.split(/\r?\n/).map((line) =>
  line.trim() ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }) });

/** Colours the editor offers (defined with the other colour values in theme-registry.ts). */
export const docColors = docTextColors, docHighlights = docHighlightColors;
export const calloutTones = ["info", "success", "warning", "danger"] as const;
export const textAligns = ["left", "center", "right", "justify"] as const;
export const mentionKinds = ["person", "page", "task"] as const;
const hex = /^#[0-9a-fA-F]{6}$/;

export class DocContentError extends Error { constructor(public reason: "TYPE" | "SIZE" | "DEPTH" | "SHAPE") { super("DOC_CONTENT_REFUSED"); } }

/** One plain address: no display name, no second recipient, no `?subject=` or other parameters, no escapes. */
const mailtoHref = /^mailto:([A-Za-z0-9._+-]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})$/i;

/** The safe https or mailto address of a link, or null. Credentials in the address, other schemes, mail parameters and malformed values are refused. */
export function safeDocHref(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  const mail = mailtoHref.exec(value.trim());
  if (mail) return `mailto:${mail[1]}`;
  try { const url = new URL(value.trim()); return url.protocol === "https:" && !url.username && !url.password ? url.toString() : null; } catch { return null; }
}

/** What a person typed in a link box, as a safe address: `http://` becomes https, a plain email address a mail link, a bare domain gets https. */
export function docLinkTarget(typed: string, safe: (value: unknown) => string | null = safeDocHref): string | null {
  const value = typed.trim();
  if (/^[^\s@:/?#]+@[^\s@:/?#]+\.[^\s@:/?#]+$/.test(value)) return safe(`mailto:${value}`);
  const address = value.replace(/^http:\/\//i, "https://");
  // Anything that names a scheme stands as it is; only a bare domain (perhaps with a port) is completed.
  // The typed address stands where the editor allows it (a lesson allows http); otherwise http becomes https.
  return safe(value) ?? safe(address) ?? (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(address) ? null : safe(`https://${address}`));
}

/** A lesson's links: https, http or a mail address. Anything else is refused where it is typed, never silently removed. */
export function safeLessonHref(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol === "mailto:") return /^[^\s@?]+@[^\s@?]+$/.test(decodeURIComponent(url.pathname)) ? url.toString() : null;
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}

/** The first link in a lesson's text that a lesson cannot keep, or null. */
export function refusedLessonLink(input: unknown): string | null {
  const walk = (node: unknown, depth: number): string | null => {
    if (!node || typeof node !== "object" || depth > 40) return null;
    const { marks, content } = node as DocNode;
    for (const mark of Array.isArray(marks) ? marks : []) if (mark?.type === "link" && !safeLessonHref(mark.attrs?.href)) return String(mark.attrs?.href ?? "").slice(0, 200);
    for (const child of Array.isArray(content) ? content : []) { const found = walk(child, depth + 1); if (found !== null) return found; }
    return null;
  };
  return walk(input, 0);
}

const int = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : undefined;
function pick(attrs: Record<string, unknown> | undefined, rules: Record<string, (value: unknown) => unknown>) {
  const out: Record<string, unknown> = {};
  for (const [key, rule] of Object.entries(rules)) { const v = rule(attrs?.[key]); if (v !== undefined) out[key] = v; }
  return Object.keys(out).length ? out : undefined;
}
const oneOf = <T extends string>(list: readonly T[]) => (v: unknown) => (list as readonly unknown[]).includes(v) ? v : undefined;
const bool = (v: unknown) => typeof v === "boolean" ? v : undefined;
const align = { textAlign: oneOf(textAligns) };
const cell = { colspan: (v: unknown) => int(v, 1, 20), rowspan: (v: unknown) => int(v, 1, 200), colwidth: (v: unknown) => Array.isArray(v) && v.length <= 20 && v.every((n) => int(n, 20, 2000) !== undefined) ? v : undefined };
const nodeAttrs: Record<string, Record<string, (value: unknown) => unknown>> = {
  doc: {}, paragraph: align, heading: { level: (v) => int(v, 1, 4), ...align }, bulletList: {}, orderedList: { start: (v) => int(v, 1, 100_000) }, listItem: {},
  taskList: {}, taskItem: { checked: bool }, blockquote: { pull: bool }, codeBlock: { language: (v) => typeof v === "string" && /^[a-z0-9+#-]{1,20}$/i.test(v) ? v : undefined }, horizontalRule: {}, hardBreak: {},
  text: {}, table: {}, tableRow: {}, tableCell: cell, tableHeader: cell, details: { open: bool }, detailsSummary: {}, detailsContent: {},
  callout: { tone: oneOf(calloutTones) }, columns: {}, column: {}, tableOfContents: { sticky: bool },
  button: { label: (v) => typeof v === "string" && v.trim() && v.length <= 80 ? v : undefined, href: (v) => safeDocHref(v) ?? undefined },
  mention: { kind: oneOf(mentionKinds), id: (v) => typeof v === "string" && /^[0-9a-zA-Z_-]{1,64}$/.test(v) ? v : undefined, label: (v) => typeof v === "string" && v.length <= 120 ? v : undefined },
};
const markAttrs: Record<string, Record<string, (value: unknown) => unknown>> = {
  bold: {}, italic: {}, underline: {}, strike: {}, code: {}, link: {}, textStyle: { color: (v) => typeof v === "string" && hex.test(v) ? v.toLowerCase() : undefined }, highlight: { color: (v) => typeof v === "string" && hex.test(v) ? v.toLowerCase() : undefined },
  badge: { color: (v) => typeof v === "string" && (docHighlightColors as readonly string[]).includes(v.toLowerCase()) ? v.toLowerCase() : undefined, strong: bool },
};

/**
 * Sanitises Tiptap JSON: only the node and mark types the editor can produce, only allow-listed attributes, https-only links, hex colours, hard size limits.
 * An unknown node or mark type is refused (never silently kept); an unsafe link is dropped but its text stays. Throws {@link DocContentError}.
 */
export type AttrRules = Record<string, (value: unknown) => unknown>;
export function sanitizeDocContent(input: unknown, extraNodes?: Record<string, AttrRules>, linkHref: (value: unknown) => string | null = safeDocHref): DocContent {
  const allowed = extraNodes ? { ...nodeAttrs, ...extraNodes } : nodeAttrs;
  let size = 0;
  try { size = new TextEncoder().encode(JSON.stringify(input)).length; } catch { throw new DocContentError("SHAPE"); }
  if (size > docLimits.contentBytes) throw new DocContentError("SIZE");
  if (!input || typeof input !== "object" || (input as DocNode).type !== "doc") throw new DocContentError("SHAPE");
  let nodes = 0;
  const clean = (raw: unknown, depth: number): DocNode => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new DocContentError("SHAPE");
    const node = raw as DocNode;
    if (++nodes > docLimits.nodes) throw new DocContentError("SIZE");
    if (depth > docLimits.depth) throw new DocContentError("DEPTH");
    if (typeof node.type !== "string" || !Object.hasOwn(allowed, node.type)) throw new DocContentError("TYPE");
    const out: DocNode = { type: node.type };
    const attrs = pick(node.attrs, allowed[node.type]); if (attrs) out.attrs = attrs;
    if (node.type === "text") {
      if (typeof node.text !== "string" || node.text.length === 0 || node.text.length > docLimits.text) throw new DocContentError("SHAPE");
      out.text = node.text;
      if (node.marks !== undefined) {
        if (!Array.isArray(node.marks) || node.marks.length > 12) throw new DocContentError("SHAPE");
        const marks: NonNullable<DocNode["marks"]> = [];
        for (const mark of node.marks) {
          if (!mark || typeof mark.type !== "string" || !Object.hasOwn(markAttrs, mark.type)) throw new DocContentError("TYPE");
          if (mark.type === "link") { const href = linkHref(mark.attrs?.href); if (href) marks.push({ type: "link", attrs: { href } }); continue; }
          const a = pick(mark.attrs, markAttrs[mark.type]);
          if ((mark.type === "textStyle" || mark.type === "highlight" || mark.type === "badge") && !a) continue;
          marks.push(a ? { type: mark.type, attrs: a } : { type: mark.type });
        }
        if (marks.length) out.marks = marks;
      }
      return out;
    }
    if (node.content !== undefined) {
      if (!Array.isArray(node.content)) throw new DocContentError("SHAPE");
      out.content = node.content.map((child) => clean(child, depth + 1));
    }
    return out;
  };
  return clean(input, 0) as DocContent;
}

// Page styles (stored per page). Sparse: only values that differ from the defaults are kept. Older pages stored `subpages` as a boolean; it still reads.
export const pageFonts = ["sans", "serif", "mono"] as const, pageSizes = ["small", "default", "large"] as const, pageWidths = ["default", "wide", "full"] as const;
export const subpageModes = ["off", "list", "table"] as const, relationshipModes = ["dialog", "inline"] as const;
export const pageStyleSchema = z.object({
  font: z.enum(pageFonts).optional(), size: z.enum(pageSizes).optional(), width: z.enum(pageWidths).optional(),
  header: z.object({ cover: z.boolean().optional(), icon: z.boolean().optional(), owner: z.boolean().optional(), contributors: z.boolean().optional(), subtitle: z.boolean().optional(), updated: z.boolean().optional() }).strict().optional(),
  sections: z.object({ subpages: z.union([z.boolean(), z.enum(subpageModes)]).optional(), relationships: z.enum(relationshipModes).optional(), outline: z.boolean().optional() }).strict().optional(),
  showStats: z.boolean().optional(), coverFileId: z.uuid().optional(),
}).strict();
export type PageStyle = z.infer<typeof pageStyleSchema>;
export type ResolvedPageStyle = { font: (typeof pageFonts)[number]; size: (typeof pageSizes)[number]; width: (typeof pageWidths)[number];
  header: { cover: boolean; icon: boolean; owner: boolean; contributors: boolean; subtitle: boolean; updated: boolean };
  sections: { subpages: (typeof subpageModes)[number]; relationships: (typeof relationshipModes)[number]; outline: boolean }; showStats: boolean; coverFileId: string | null };
export function resolvePageStyle(style: PageStyle | null | undefined): ResolvedPageStyle {
  const sub = style?.sections?.subpages;
  return { font: style?.font ?? "sans", size: style?.size ?? "default", width: style?.width ?? "default",
    header: { cover: style?.header?.cover ?? false, icon: style?.header?.icon ?? true, owner: style?.header?.owner ?? true, contributors: style?.header?.contributors ?? false, subtitle: style?.header?.subtitle ?? false, updated: style?.header?.updated ?? true },
    sections: { subpages: sub === true ? "list" : sub === false ? "off" : sub ?? "table", relationships: style?.sections?.relationships ?? "dialog", outline: style?.sections?.outline ?? false },
    showStats: style?.showStats ?? false, coverFileId: style?.coverFileId ?? null };
}

// Names.
export const folderNameSchema = z.string().trim().min(1).max(docLimits.folderName);
export const docTitleSchema = z.string().trim().max(docLimits.title);
export const pageTitleSchema = z.string().trim().max(docLimits.title);
/** The key two folder names compare by: case and surrounding whitespace do not make a different name. */
export const folderNameKey = (name: string) => name.trim().toLocaleLowerCase("en");

// Text statistics and outline, computed from the JSON so the editor and tests share one rule.
export function docText(node: DocNode | DocContent | null | undefined): string {
  if (!node) return "";
  if ((node as DocNode).text) return (node as DocNode).text!;
  if (node.type === "mention") return `@${String((node as DocNode).attrs?.label ?? "")}`;
  if (node.type === "button") return String((node as DocNode).attrs?.label ?? "");
  const children = (node.content ?? []) as DocNode[];
  const block = (type: string) => ["paragraph", "heading", "listItem", "taskItem", "tableCell", "tableHeader", "detailsSummary", "codeBlock", "blockquote", "callout", "tableRow"].includes(type);
  return children.map((child) => docText(child) + (block(child.type) ? "\n" : "")).join("");
}
export function contentStats(content: DocContent | null | undefined) {
  const text = docText(content), words = text.split(/\s+/).filter(Boolean).length;
  return { words, characters: text.replace(/\s/g, "").length, readingMinutes: words === 0 ? 0 : Math.max(1, Math.ceil(words / 200)) };
}
export type OutlineItem = { level: number; text: string };
export function docOutline(content: DocContent | null | undefined): OutlineItem[] {
  const out: OutlineItem[] = [];
  const walk = (node: DocNode) => { if (node.type === "heading") { const text = docText(node).trim(); if (text) out.push({ level: Number(node.attrs?.level) || 1, text }); } node.content?.forEach(walk); };
  (content?.content ?? []).forEach(walk);
  return out;
}

// Page tree.
export type TreePage = { id: string; parentId: string | null; position: number; title: string; icon: string | null; archivedAt: string | null; protected: boolean };
export type PageTreeNode = TreePage & { depth: number; children: PageTreeNode[] };
export function buildPageTree(pages: readonly TreePage[]): PageTreeNode[] {
  const byParent = new Map<string | null, TreePage[]>();
  for (const page of pages) { const list = byParent.get(page.parentId) ?? []; list.push(page); byParent.set(page.parentId, list); }
  const grow = (parent: string | null, depth: number): PageTreeNode[] => (byParent.get(parent) ?? []).slice().sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)).map((p) => ({ ...p, depth, children: grow(p.id, depth + 1) }));
  const ids = new Set(pages.map((p) => p.id));
  // A page whose parent is missing (archived above it) is shown at the top so it is never lost.
  const roots = grow(null, 0);
  const orphans = pages.filter((p) => p.parentId && !ids.has(p.parentId)).map((p) => ({ ...p, depth: 0, children: grow(p.id, 1) }));
  return [...roots, ...orphans];
}
export const flattenTree = (nodes: readonly PageTreeNode[]): PageTreeNode[] => nodes.flatMap((n) => [n, ...flattenTree(n.children)]);
/** Ids of a page and everything below it. */
export function subtreeIds(pages: readonly { id: string; parentId: string | null }[], id: string): string[] {
  const out = [id]; const kids = (p: string) => pages.filter((x) => x.parentId === p).map((x) => x.id);
  for (let i = 0; i < out.length; i++) out.push(...kids(out[i]));
  return out;
}
/** Moves `id` to `index` among `ids` (the dense sibling order). Out-of-range indexes clamp. */
export function reorder(ids: readonly string[], id: string, index: number): string[] {
  const rest = ids.filter((x) => x !== id), at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

// Access. One rule for the server, the database policies (`docs_rank` in migration 0093) and the interface, so no control is offered that would be refused.
// 4 manage (owners, admins, the doc's owner), 3 edit, 2 comment, 1 view, 0 none. A ministry "viewer" never edits (capped at comment); `private` hides a doc from members it is not shared with.
export type ShareRole = "view" | "comment" | "edit";
export const shareRoles: readonly ShareRole[] = ["view", "comment", "edit"];
const shareRank = (role: string | null | undefined) => role === "edit" ? 3 : role === "comment" ? 2 : role === "view" ? 1 : 0;
export type DocAccessInput = { role: string; isOwner: boolean; visibility: string; ministryAccess: string; share: string | null };
export function docRank(i: DocAccessInput): 0 | 1 | 2 | 3 | 4 {
  // Same as docs_rank in the database. A guest (and a collaborator without an Office grant, who maps to guest) reaches a doc only through a share, and only to view.
  if (i.role === "guest" || i.role === "campaign_guest") return shareRank(i.share) >= 1 ? 1 : 0;
  if (!["owner", "admin", "member", "viewer"].includes(i.role)) return 0;
  if (i.role === "owner" || i.role === "admin") return 4;
  if (i.isOwner && i.role === "member") return 4;
  const granted = Math.max(shareRank(i.share), i.visibility === "ministry" ? shareRank(i.ministryAccess) : 0);
  return Math.min(granted, i.role === "viewer" ? 2 : 3) as 0 | 1 | 2 | 3;
}
export type DocRights = { manage: boolean; write: boolean; comment: boolean; read: boolean; /** Set when the person has only a page share: no access to the rest of the doc. */ pageOnly?: boolean };
export const rightsOf = (rank: number): DocRights => ({ manage: rank >= 4, write: rank >= 3, comment: rank >= 2, read: rank >= 1 });
export const docRights = (role: string, ownerId: string, userId: string, access: { visibility?: string; ministryAccess?: string; share?: string | null } = {}): DocRights =>
  rightsOf(docRank({ role, isOwner: ownerId === userId, visibility: access.visibility ?? "private", ministryAccess: access.ministryAccess ?? "view", share: access.share ?? null }));

// Templates: a template is a small tree of pages (parent is the index of the parent page in the list, or null).
export type TemplatePage = { title: string; content: DocContent; parent: number | null };
export const templateCategories = ["meetings", "worship", "events", "people", "planning", "other"] as const;
export type TemplateCategory = (typeof templateCategories)[number];
export const templateNameSchema = z.string().trim().min(1).max(80);
export const commentBodySchema = z.string().trim().min(1).max(2000);
/** Ids of the people @mentioned in comment text are carried separately; the text keeps the display name. */

/**
 * The fields of a page that are changed but not yet confirmed saved, or null when nothing is pending. Text edits and title changes are
 * counted, a style change is held until a save confirms it; `getContent` runs only when the text changed. Used by the editor's
 * autosave and by the page-leave flush, so a style toggle is sent with, or without, pending text.
 */
export function pendingPageFields(state: { edits: number; savedEdits: number; title: string; savedTitle: string; subtitle?: string; savedSubtitle?: string; style: PageStyle | null; icon?: { value: string | null } | null; getContent: () => unknown }) {
  const textChanged = state.edits !== state.savedEdits, titleChanged = state.title !== state.savedTitle, subtitleChanged = state.subtitle !== undefined && state.subtitle !== state.savedSubtitle;
  if (!textChanged && !titleChanged && !subtitleChanged && state.style === null && !state.icon) return null;
  return { ...(textChanged ? { content: state.getContent() } : {}), ...(titleChanged ? { title: state.title } : {}), ...(subtitleChanged ? { subtitle: state.subtitle } : {}), ...(state.style !== null ? { style: state.style } : {}), ...(state.icon ? { icon: state.icon.value } : {}) };
}
