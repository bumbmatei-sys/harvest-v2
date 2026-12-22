// A personal note's text is Markdown in the plain `body` column: the editor reads it into blocks and writes it back. Pure; safe in the browser.
// Two promises: a block the person did not change keeps its original text exactly, and nothing typed is lost to Markdown.
import { marked, Marked } from "marked";
import { docText, type DocContent, type DocNode } from "./docs";
import { docToMarkdown, htmlToBlocks } from "./docs-convert";

export const noteBodyLimit = 100_000;

const options = { async: false, gfm: true, breaks: true } as const;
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
  return words(source.replace(/^\s*(\d+[.)]|[-*+])\s+(\[[ xX]\]\s+)?/gm, "")).every((word) => {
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

/** The editor adds empty attributes and its own order; this compares what a block says. */
const shape = (node: DocNode): string => JSON.stringify([node.type, node.text ?? "",
  Object.entries(node.attrs ?? {}).filter(([key, value]) => value !== null && value !== undefined && ["level", "checked", "start", "href"].includes(key) && !(key === "start" && value === 1)),
  (node.marks ?? []).map((mark) => [mark.type, mark.type === "link" ? mark.attrs?.href : ""]).sort(),
  (node.content ?? []).map(shape)]);
const same = (a: DocNode[], b: DocNode[]) => a.length === b.length && a.every((node, i) => shape(node) === shape(b[i]));

/** One block as Markdown: the plainest text that reads back as the same block. */
function write(block: DocNode): string {
  const escaped = docToMarkdown({ type: "doc", content: [block] }).replace(/\n+$/, "");
  if (!escaped) return docText({ type: "doc", content: [block] } as DocContent).trim();
  const bare = escaped.replace(/\\([\\`*_{}[\]()#+!|~<>])/g, "$1");
  const reads = (text: string) => same(noteToDoc(text).content!, [block]);
  if (reads(bare)) return bare;
  if (reads(escaped)) return escaped;
  // A line that would start a list, a quote or a rule keeps its first sign literal.
  return escaped.replace(/^(\s*)([-=>])/gm, "$1\\$2").replace(/^(\s*\d+)([.)])(\s)/gm, "$1\\$2$3");
}
const lists = new Set(["bulletList", "orderedList", "taskList"]);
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
  return marked.parse(docToNote({ type: "doc", content: htmlToBlocks(described) }), options) as string;
}
/** The words of a note without its Markdown marks, for a list line and search. */
export function noteSnippet(body: string, length = 120): string {
  const text = noteToDoc(body).content!.map(function read(node: DocNode): string {
    return node.text ?? (node.type === "hardBreak" ? " " : (node.content ?? []).map(read).join(node.content?.some((child) => child.type === "text" || child.type === "hardBreak") ? "" : " "));
  }).join(" ");
  return text.replace(/\s+/g, " ").trim().slice(0, length);
}
