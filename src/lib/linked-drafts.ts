/** A draft made from another record (U07): what may be the source, what may be made, and the plain text carried over. Client-safe. */
export const draftSources = ["article", "event", "doc", "project"] as const;
export type DraftSource = (typeof draftSources)[number];
export const draftTargets = ["social", "newsletter", "lesson"] as const;
export type DraftTarget = (typeof draftTargets)[number];
/** What the source says now: a title and its paragraphs as plain text. */
export type SourceText = { title: string; paragraphs: string[] };

/** A draft made from a source; `changed` when the source's words are no longer the ones carried over. Nothing updates the draft. */
export type MadeDraft = { id: string; target: DraftTarget; href: string; createdAt: string; changed: boolean };
export type DraftOrigin = { id: string; source: DraftSource; title: string; href: string; createdAt: string; changed: boolean };

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
/** A single line without control characters, for a title or a subject. */
export const oneLine = (text: string, max: number) => clip(text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim(), max);
/** The whole source as one text, cut at `max` characters. */
export const asText = (source: SourceText, max: number) => clip([source.title, ...source.paragraphs].join("\n\n"), max);
/** Paragraphs that fit in `maxBytes` of editor document, the last one cut; never empty. */
export function asParagraphs(source: SourceText, maxBytes: number) {
  const out: { type: "paragraph"; content: { type: "text"; text: string }[] }[] = [];
  const size = () => new TextEncoder().encode(JSON.stringify(out)).length;
  for (const text of source.paragraphs.length ? source.paragraphs : [source.title]) {
    out.push({ type: "paragraph", content: [{ type: "text", text: clip(text, 4000) }] });
    if (size() > maxBytes) { out.pop(); break; }
  }
  if (!out.length) out.push({ type: "paragraph", content: [{ type: "text", text: oneLine(source.title, 200) || "…" }] });
  return out;
}
