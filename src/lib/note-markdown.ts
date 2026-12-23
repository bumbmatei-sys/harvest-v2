// A personal note's text is Markdown in the plain `body` column: the editor reads it into blocks and writes it back. Pure; safe in the browser.
// Two promises: a block the person did not change keeps its original text exactly, and nothing typed is lost to Markdown.
import { marked, Marked } from "marked";
import { docText, type DocContent, type DocNode } from "./docs";
import { docToHtml, docToMarkdown, htmlToBlocks, keepBareEmails } from "./docs-convert";

export const noteBodyLimit = 100_000;

const options = { async: false, gfm: true, breaks: true, walkTokens: keepBareEmails } as const;
const empty: DocNode = { type: "paragraph" };
/** Typed text as it stands: every line kept, no Markdown read into it. */
const literal = (source: string): DocNode => ({ type: "paragraph", content: source.split("\n").flatMap((line, i) => [
  ...(i ? [{ type: "hardBreak" }] : []), ...(line ? [{ type: "text", text: line }] : [])]) });
const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) ?? [];
const plain = (node: DocNode): string => [node.text ?? "", ...(node.marks ?? []).map((mark) => String(mark.attrs?.href ?? "")), ...(node.content ?? []).map(plain)].join(" ");
/** True when every word of the source is still in the blocks (list numbers and boxes aside), so parsing lost nothing. */
function keepsAll(source: string, blocks: DocNode[]) {
  const left = blocks.map(plain).join(" ");
  let from = 0;
  const typed = words(source.replace(/^\s*(\d+[.)]|[-*+])\s+(\[[ xX]\]\s+)?/gm, ""));
  // A block longer than the editor's own limit would come back cut.
  if (words(left).join("").length < typed.join("").length) return false;
  return typed.every((word) => {
    const at = left.indexOf(word, from);
    if (at >= 0) from = at + word.length;
    return at >= 0 || left.includes(word);
  });
}
type Piece = { raw: string; gap: string; blocks: DocNode[] };
/** The note cut into its Markdown blocks, each with its own source and the blank space before it. */
function pieces(body: string): Piece[] {
  const out: Piece[] = [];
  let gap = "";
  for (const token of new Marked({ gfm: true, breaks: true }).lexer(body)) {
    const raw = token.raw.replace(/\n+$/, ""), tail = token.raw.slice(raw.length);
    if (!raw.trim()) { gap += token.raw; continue; }
    if (raw.trim() === "<!-- -->") { gap += token.raw; continue; }
    let blocks = token.type === "def" ? [] : htmlToBlocks(marked.parse(raw, options) as string);
    if (!blocks.length || !keepsAll(raw, blocks)) blocks = [literal(raw)];
    out.push({ raw, gap, blocks });
    gap = tail;
  }
  return out;
}
/** A single line break stays a line break, so notes written as plain text keep their lines. */
export function noteToDoc(body: string): DocContent {
  const content = pieces(body.replace(/\r\n?/g, "\n")).flatMap((piece) => piece.blocks);
  return { type: "doc", content: content.length ? content : [empty] };
}

const inlineTypes = new Set(["text", "hardBreak"]);
const marksOf = (node: DocNode, text: string) => (node.marks ?? [])
  // An address the editor or the parser turned into a link on its own is the same as the typed address.
  .filter((mark) => !(mark.type === "link" && [text, `http://${text}`, `mailto:${text}`].includes(String(mark.attrs?.href))))
  .map((mark) => [mark.type, mark.type === "link" ? mark.attrs?.href : ""]).sort();
/** Text runs with the same marks are one run; space at the edges of a block says nothing. */
function runs(nodes: DocNode[]) {
  const out: [string, string, unknown[]][] = [];
  for (const node of nodes) {
    const next: [string, string, unknown[]] = [node.type, node.text ?? "", marksOf(node, node.text ?? "")], last = out[out.length - 1];
    if (last && next[0] === "text" && last[0] === "text" && JSON.stringify(last[2]) === JSON.stringify(next[2])) last[1] += next[1];
    else out.push(next);
  }
  const edge = (at: number, trim: RegExp) => { const run = out.at(at); if (run?.[0] === "text") run[1] = run[1].replace(trim, ""); };
  edge(0, /^\s+/); edge(-1, /\s+$/);
  return out.filter((run) => run[0] !== "text" || run[1]);
}
/** The editor adds empty attributes and its own order; this compares what a block says. */
const shape = (node: DocNode): string => JSON.stringify([node.type,
  Object.entries(node.attrs ?? {}).filter(([key, value]) => value !== null && value !== undefined && ["level", "checked", "start"].includes(key) && !(key === "start" && value === 1)),
  node.content?.some((child) => inlineTypes.has(child.type)) ? runs(node.content) : (node.content ?? []).map(shape)]);
const same = (a: DocNode[], b: DocNode[]) => a.length === b.length && a.every((node, i) => shape(node) === shape(b[i]));

const emphasis = new Set(["bold", "italic", "strike", "underline"]);
const lists = new Set(["bulletList", "orderedList", "taskList"]);
/**
 * A list item's lines as Markdown can hold them: an empty line starts a new paragraph in the same item, and a line cannot begin with space.
 */
function itemParagraphs(node: DocNode): DocNode[] {
  if (node.type !== "paragraph" || !node.content) return [node];
  const parts: DocNode[][] = [[]];
  for (const child of node.content) {
    const part = parts[parts.length - 1], after = part[part.length - 1];
    if (child.type === "hardBreak" && after?.type === "hardBreak") { part.pop(); parts.push([]); }
    else if (child.type === "text" && (!after || after.type === "hardBreak")) { const text = (child.text ?? "").replace(/^\s+/, ""); if (text) part.push({ ...child, text }); }
    else part.push(child);
  }
  return parts.map((part) => (part[part.length - 1]?.type === "hardBreak" ? part.slice(0, -1) : part)).filter((part) => part.length).map((content) => ({ ...node, content }));
}
/** Markdown cannot open or close emphasis next to a space, so edge spaces move outside the marks. */
function tidy(node: DocNode): DocNode {
  if (!node.content) return node;
  if (node.type === "listItem" || node.type === "taskItem") {
    const content = node.content.flatMap((child) => child.type === "paragraph" ? itemParagraphs(child) : [child]).map(tidy);
    return { ...node, content: content.length ? content : [empty] };
  }
  return { ...node, content: node.content.flatMap((child) => {
    if (child.type !== "text" || !child.marks?.some((mark) => emphasis.has(mark.type))) return [tidy(child)];
    const [, before, inside, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(child.text ?? "")!;
    return [before && { type: "text", text: before }, inside && { ...child, text: inside }, after && { type: "text", text: after }].filter(Boolean) as DocNode[];
  }) };
}
const address = /((?:https?:\\?\/\\?\/|www\\?\.)\S+|[^\s@]+@[^\s@]+\.[^\s@]+)/g;
const clean = (text: string) => text.replace(address, (found) => found.replace(/\\/g, ""));
const unescape = (text: string) => text.replace(/\\([\\`*_{}[\]()#+!|~<>])/g, "$1");

/** One block as the plainest Markdown that reads back as the same block, or null when none does. */
function exact(block: DocNode): { text: string; reads: boolean } {
  const escaped = clean(docToMarkdown({ type: "doc", content: [block] }).replace(/\n+$/, ""));
  if (!escaped) return { text: docText({ type: "doc", content: [block] } as DocContent).trim(), reads: true };
  const reads = (text: string) => same(noteToDoc(text).content!, [block]);
  const bare = unescape(escaped);
  if (reads(bare)) return { text: bare, reads: true };
  if (reads(escaped)) return { text: escaped, reads: true };
  // A list stays a list, tick boxes and all: its markers are never made literal.
  if (lists.has(block.type)) return { text: escaped, reads: false };
  // A line that would start a list, a quote or a rule keeps its first sign literal.
  const started = escaped.replace(/^(\s*)([-=>])/gm, "$1\\$2").replace(/^(\s*\d+)([.)])(\s)/gm, "$1\\$2$3");
  return { text: started, reads: reads(started) };
}
/** Where Markdown cannot hold a bold or italic (next to some punctuation), the words stay and that mark goes, rather than stars appearing. */
function write(block: DocNode): string {
  // Space after the last word of a block says nothing and would not be read back.
  const tidied = tidy(block), first = exact(tidied);
  if (first.reads) return first.text.trimEnd();
  let marked = 0;
  const keep = (node: DocNode, allowed: Set<number>): DocNode => node.content ? { ...node, content: node.content.map((child) => keep(child, allowed)) }
    : { ...node, ...(node.marks ? { marks: node.marks.filter((mark) => !emphasis.has(mark.type) || allowed.has(marked++)) } : {}) };
  // When the emphasis is not what stands in the way, it stays.
  if (!exact(keep(tidied, new Set())).reads) return first.text.trimEnd();
  const allowed = new Set<number>(), total = () => { marked = 0; keep(tidied, new Set()); return marked; };
  for (let i = 0, count = total(); i < count; i += 1) {
    allowed.add(i); marked = 0;
    if (!exact(keep(tidied, allowed)).reads) allowed.delete(i);
  }
  marked = 0;
  return exact(keep(tidied, allowed)).text.trimEnd();
}
/** `original` is the text the note was opened with: its untouched blocks are written back exactly as they were. */
export function docToNote(doc: DocContent, original = "") {
  const source = pieces(original.replace(/\r\n?/g, "\n")), content = doc.content ?? [];
  if (original && same(content, noteToDoc(original).content!)) return original;
  let text = "", previousList = false, next = 0;
  for (let i = 0; i < content.length;) {
    const found = source.findIndex((piece, at) => at >= next && same(content.slice(i, i + piece.blocks.length), piece.blocks));
    const list = lists.has(content[i].type);
    const part = found >= 0 ? source[found].raw : write(content[i]);
    const follows = found >= 0 && found === next && text !== "";
    const gap = follows ? source[found].gap || "\n" : list && previousList ? "\n\n<!-- -->\n\n" : "\n\n";
    if (part) { text += `${text ? gap : ""}${part}`; previousList = list; }
    if (found >= 0) { i += source[found].blocks.length; next = found + 1; } else i += 1;
  }
  return text.trim() ? text : "";
}
/** Pasted HTML cut down to what a note can hold; a picture leaves its description behind as text. */
export function notePasteHtml(html: string) {
  const described = html.replace(/<img\b[^>]*?\balt\s*=\s*("([^"]*)"|'([^']*)')[^>]*>/gi, (_all, _quoted, a?: string, b?: string) => ` ${a ?? b ?? ""} `);
  // Written and read once as a note, then turned into HTML that escapes every text.
  const kept = noteToDoc(docToNote({ type: "doc", content: htmlToBlocks(described) }));
  return docToHtml(kept).replace(/(<li data-type="taskItem" data-checked="(?:true|false)">)[☑☐] /g, "$1");
}
/** The words of a note without its Markdown marks, for a list line and search. */
export function noteSnippet(body: string, length = 120): string {
  const text = noteToDoc(body).content!.map(function read(node: DocNode): string {
    return node.text ?? (node.type === "hardBreak" ? " " : (node.content ?? []).map(read).join(node.content?.some((child) => child.type === "text" || child.type === "hardBreak") ? "" : " "));
  }).join(" ");
  return text.replace(/\s+/g, " ").trim().slice(0, length);
}
