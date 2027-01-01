/**
 * Why a newsletter or block article cannot be stored, named by the part to open. The rules are `emailDocumentSchema`'s own; this only says where the first
 * one is broken, so an editor can lead there instead of asking for "the highlighted fields".
 */
import { blockPictures, blockSchema, brandKitSchema, coverSchema, emailDocumentSchema, pictureNeedsAlt, type EmailBlock, type EmailDocument } from "./blocks";

export type DocumentProblem =
  | { at: "part"; id: string; type: EmailBlock["type"]; why: "picture" | "link" | "field" }
  | { at: "cover"; why: "picture" | "link" | "field" }
  | { at: "design" }
  | { at: "tooMany" }
  | { at: "tooLong" };

const why = (issues: readonly { path: readonly PropertyKey[] }[]) => issues.some((issue) => issue.path.some((key) => /url|href/i.test(String(key)))) ? "link" : "field";

export function documentProblem(doc: EmailDocument): DocumentProblem | null {
  if (emailDocumentSchema.safeParse(doc).success) return null;
  if (doc.cover) {
    const cover = coverSchema.safeParse(doc.cover);
    if (!cover.success) return { at: "cover", why: why(cover.error.issues) };
    if (pictureNeedsAlt(doc.cover, false)) return { at: "cover", why: "picture" };
  }
  for (const block of doc.blocks) {
    const parsed = blockSchema.safeParse(block), part = { at: "part", id: block.id, type: block.type } as const;
    if (!parsed.success) return { ...part, why: why(parsed.error.issues) };
    if (blockPictures(block).some((picture) => pictureNeedsAlt(picture, block.type === "image"))) return { ...part, why: "picture" };
  }
  if (!brandKitSchema.safeParse(doc.brand).success) return { at: "design" };
  return doc.blocks.length > 50 ? { at: "tooMany" } : { at: "tooLong" };
}
