/** A draft made from another record (U07): what may be the source, what may be made, and the plain text carried over. Client-safe. */
export const draftSources = ["article", "event", "doc", "project"] as const;
export type DraftSource = (typeof draftSources)[number];
export const draftTargets = ["social", "newsletter", "lesson"] as const;
export type DraftTarget = (typeof draftTargets)[number];
/** What the source says: a title, its time and place when it has them, and its text, all as plain single paragraphs. */
export type SourceText = { title: string; time: string | null; place: string | null; text: string[] };
export const paragraphsOf = (source: SourceText) => [source.time, source.place, ...source.text].filter((line): line is string => !!line);

/** A draft made from a source; `changed` when the source's words are no longer the ones carried over. Nothing updates the draft. */
export type MadeDraft = { id: string; target: DraftTarget; href: string; createdAt: string; changed: boolean };
export type DraftOrigin = { id: string; source: DraftSource; title: string; href: string; createdAt: string; changed: boolean };

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
/** A single line without control characters, for a title or a subject. */
export const oneLine = (text: string, max: number) => clip(text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim(), max);
/** The whole source as one text, cut at `max` characters. */
export const asText = (source: SourceText, max: number) => clip([source.title, ...paragraphsOf(source)].join("\n\n"), max);
/** Paragraphs that fit in `maxBytes` of editor document, the last one cut; never empty. */
export function asParagraphs(source: SourceText, maxBytes: number) {
  const out: { type: "paragraph"; content: { type: "text"; text: string }[] }[] = [];
  const size = () => new TextEncoder().encode(JSON.stringify(out)).length;
  const paragraphs = paragraphsOf(source);
  for (const text of paragraphs.length ? paragraphs : [source.title]) {
    out.push({ type: "paragraph", content: [{ type: "text", text: clip(text, 4000) }] });
    if (size() > maxBytes) { out.pop(); break; }
  }
  if (!out.length) out.push({ type: "paragraph", content: [{ type: "text", text: oneLine(source.title, 200) || "…" }] });
  return out;
}

export const changeParts = ["title", "time", "place", "text"] as const;
/** One difference between what the draft was made from and what the source says now; `after` is the new line before it. */
export type SourceChange = { part: (typeof changeParts)[number]; old: string | null; now: string | null; after: string | null };

/** The paragraphs that were replaced, added or removed, pairing a removed one with the added one in its place. */
function textChanges(old: string[], now: string[], first: string): SourceChange[] {
  const common = Array.from({ length: old.length + 1 }, () => new Array<number>(now.length + 1).fill(0));
  for (let i = old.length - 1; i >= 0; i--) for (let j = now.length - 1; j >= 0; j--)
    common[i][j] = old[i] === now[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  const out: SourceChange[] = [];
  let removed: string[] = [], added: { line: string; after: string }[] = [], i = 0, j = 0;
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++)
      out.push({ part: "text", old: removed[k] ?? null, now: added[k]?.line ?? null, after: added[k]?.after ?? null });
    removed = []; added = [];
  };
  while (i < old.length || j < now.length) {
    if (i < old.length && j < now.length && old[i] === now[j]) { flush(); i++; j++; }
    else if (j >= now.length || (i < old.length && common[i + 1][j] >= common[i][j + 1])) removed.push(old[i++]);
    else { added.push({ line: now[j], after: j ? now[j - 1] : first }); j++; }
  }
  flush();
  return out;
}
export function sourceChanges(old: SourceText, now: SourceText): SourceChange[] {
  const out: SourceChange[] = [];
  let after = now.title;
  if (old.title !== now.title) out.push({ part: "title", old: old.title, now: now.title, after: null });
  for (const part of ["time", "place"] as const) {
    if (old[part] !== now[part]) out.push({ part, old: old[part], now: now[part], after });
    after = now[part] ?? after;
  }
  return [...out, ...textChanges(old.text, now.text, after)];
}

/** Whether a line of the draft is still the source's words, which may have been cut to fit. */
export const sameWords = (line: string, source: string) => line === source || (line.endsWith("…") && source.startsWith(line.slice(0, -1).trimEnd()));

/**
 * Puts the new words where the draft still has the old ones. A line the person changed is never touched: its change is reported in `kept`.
 * `textOf` answers null for a block that is not plain words. New lines go after the line they follow in the source, else at the end.
 */
export function applyChanges<Block>(input: Block[], changes: SourceChange[], shape: { textOf: (block: Block) => string | null; make: (text: string, like?: Block) => Block; gap?: Block }) {
  const blocks = [...input], kept: boolean[] = [];
  const find = (words: string) => blocks.findIndex((block) => { const line = shape.textOf(block); return line !== null && sameWords(line, words); });
  for (const change of changes) {
    if (change.old !== null) {
      const at = find(change.old);
      kept.push(at < 0);
      if (at < 0) continue;
      if (change.now !== null) blocks[at] = shape.make(change.now, blocks[at]);
      else blocks.splice(shape.gap !== undefined && at > 0 && shape.textOf(blocks[at - 1]) === "" ? at - 1 : at, shape.gap !== undefined && at > 0 && shape.textOf(blocks[at - 1]) === "" ? 2 : 1);
    } else {
      kept.push(false);
      const anchor = change.after === null ? -1 : find(change.after);
      blocks.splice(anchor < 0 ? blocks.length : anchor + 1, 0, ...(shape.gap !== undefined ? [shape.gap] : []), shape.make(change.now!));
    }
  }
  return { blocks, kept };
}

/** What "Undo" puts back: the link's own memory, and the draft as it was with the version it must still have. */
export type DraftUndo = { sourceHash: string; sourceText: SourceText; sourceVersion: number | null; keptHash: string | null;
  draft?: { version: number; before: unknown } };
