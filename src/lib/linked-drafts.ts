/** A draft made from another record (U07): what may be the source, what may be made, and the plain text carried over. Client-safe. */
export const draftSources = ["article", "event", "doc", "project"] as const;
export type DraftSource = (typeof draftSources)[number];
export const draftTargets = ["social", "newsletter", "lesson", "article", "workbook", "report"] as const;
export type DraftTarget = (typeof draftTargets)[number];
/** An article is not made from an article, and a report is about something that happened or a project. */
export const targetFits = (source: DraftSource, target: DraftTarget) => target === "article" ? source !== "article" : target === "report" ? source === "event" || source === "project" : true;
/** What the source says: a title, its time and place when it has them, and its text, all as plain single paragraphs. */
export type SourceText = { title: string; time: string | null; place: string | null; text: string[] };
export const paragraphsOf = (source: SourceText) => [source.time, source.place, ...source.text].filter((line): line is string => !!line);

/** A draft made from a source; `changed` when the source's words are no longer the ones carried over. Nothing updates the draft. */
export type MadeDraft = { id: string; target: DraftTarget; href: string; createdAt: string; changed: boolean };
/** The query value that opens a community's composer filled in from a record: "project:<id>". Nothing is saved until the person posts. */
export const discussionQuery = (source: DraftSource, id: string) => `${source}:${id}`;
export function parseDiscussionQuery(value: string | undefined) {
  const [source, id, more] = (value ?? "").split(":");
  return !more && (draftSources as readonly string[]).includes(source) && /^[0-9a-f-]{36}$/.test(id ?? "") ? { kind: source as DraftSource, id } : null;
}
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

/** The most lines of a source that are remembered, compared and put back: the same for all three. */
export const maxLines = 1000;
export const changeParts = ["title", "time", "place", "text"] as const;
export type ChangePart = (typeof changeParts)[number];
/**
 * What the link remembers of one line of the source: its part and a fingerprint, never its words. `also` holds the fingerprints of the other forms the
 * line took in the draft (cut to fit a title or the end of a post).
 */
export type Line = { part: ChangePart; hash: string; also?: string[] };
export type NowLine = { part: ChangePart; text: string; hash: string };
/** One difference: the fingerprints of what the draft was made from, and what the source says now; `after` is the new line before it. */
export type SourceChange = { part: ChangePart; old: string[] | null; now: string | null; after: string | null };
const forms = (line: Line) => [line.hash, ...(line.also ?? [])];

/** Lines replaced, added or removed. Title, time and place are compared by part; text pairs a removed line with the added one in its place. */
export function sourceChanges(old: Line[], now: NowLine[]): SourceChange[] {
  const out: SourceChange[] = [];
  const before = (index: number) => (index > 0 ? now[index - 1].text : null);
  for (const part of ["title", "time", "place"] as const) {
    const was = old.find((line) => line.part === part), at = now.findIndex((line) => line.part === part);
    if (was?.hash !== now[at]?.hash) out.push({ part, old: was ? forms(was) : null, now: now[at]?.text ?? null, after: before(at) });
  }
  const a = old.filter((line) => line.part === "text"), b = now.map((line, index) => ({ ...line, index })).filter((line) => line.part === "text");
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    common[i][j] = a[i].hash === b[j].hash ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
  let removed: Line[] = [], added: typeof b = [], i = 0, j = 0;
  const flush = () => {
    for (let k = 0; k < Math.max(removed.length, added.length); k++)
      out.push({ part: "text", old: removed[k] ? forms(removed[k]) : null, now: added[k]?.text ?? null, after: added[k] ? before(added[k].index) : null });
    removed = []; added = [];
  };
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i].hash === b[j].hash) { flush(); i++; j++; }
    else if (j >= b.length || (i < a.length && common[i + 1][j] >= common[i][j + 1])) removed.push(a[i++]);
    else added.push(b[j++]);
  }
  flush();
  return out;
}

/** Whether a line of the draft is the new line it should follow, which may have been cut to fit. */
const sameWords = (line: string, source: string) => line === source || (line.endsWith("…") && source.startsWith(line.slice(0, -1).trimEnd()));

/**
 * Puts the new words where the draft still has the old ones (`isOld`). A line the person changed is never touched: its change is reported in `kept`,
 * and `found` holds the draft's own line that was still the old one. `textOf` answers null for a block that is not plain words.
 * New lines go after the line they follow in the source, else at the end.
 */
export function applyChanges<Block>(input: Block[], changes: SourceChange[], shape: { textOf: (block: Block) => string | null; make: (text: string, like?: Block) => Block;
  isOld: (line: string, old: string[]) => boolean; gap?: Block }) {
  const blocks = [...input], kept: boolean[] = [], found: (string | null)[] = [];
  const find = (match: (line: string) => boolean) => blocks.findIndex((block) => { const line = shape.textOf(block); return line !== null && match(line); });
  for (const change of changes) {
    const old = change.old;
    if (old !== null) {
      const at = find((line) => shape.isOld(line, old));
      kept.push(at < 0);
      found.push(at < 0 ? null : shape.textOf(blocks[at]));
      if (at < 0) continue;
      if (change.now !== null) blocks[at] = shape.make(change.now, blocks[at]);
      else {
        // A removed line takes the blank line before it along.
        const blank = shape.gap !== undefined && at > 0 && shape.textOf(blocks[at - 1]) === "";
        blocks.splice(blank ? at - 1 : at, blank ? 2 : 1);
      }
    } else {
      kept.push(false);
      found.push(null);
      if (change.now === null) continue;
      const after = change.after, anchor = after === null ? -1 : find((line) => sameWords(line, after));
      blocks.splice(anchor < 0 ? blocks.length : anchor + 1, 0, ...(shape.gap !== undefined ? [shape.gap] : []), shape.make(change.now));
    }
  }
  return { blocks, kept, found };
}
