/** Pure helpers for reusing the stabilized Newsletter EmailDocument block schema inside Writing (Point 40).
 *  Zero second block schema: all block definitions, validation, and rendering come from src/lib/email/. */
import type { DocContent } from "@/lib/docs";
import { defaultBrand, documentFileIds, newId, type BrandKit, type EmailDocument } from "@/lib/email/blocks";
import { renderEmail } from "@/lib/email/render";
import type { RichBlock, RichDoc } from "@/lib/rich-text";

/** Marker wrapping a Newsletter-engine EmailDocument inside a Writing post without losing legacy DocContent support. */
export type ArticleBlocksEnvelope = {
  kind: "harvest-blocks-v1";
  doc: EmailDocument;
};

/** Checks whether a stored body value is already an EmailDocument block envelope. */
export function isArticleBlocksEnvelope(value: unknown): value is ArticleBlocksEnvelope {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as ArticleBlocksEnvelope).kind === "harvest-blocks-v1" &&
      (value as ArticleBlocksEnvelope).doc &&
      Array.isArray((value as ArticleBlocksEnvelope).doc.blocks),
  );
}

/** Converts a legacy Docs-style article body into a single-text-block EmailDocument for editing in the shared engine. */
export function emailDocFromLegacyBody(body: DocContent | null | undefined, brand: BrandKit = defaultBrand): EmailDocument {
  const blocks: RichBlock[] = [];
  for (const node of body?.content ?? []) {
    if (node.type === "paragraph" || node.type === "heading" || node.type === "bulletList" || node.type === "orderedList" || node.type === "blockquote") {
      blocks.push(node as unknown as RichBlock);
    }
  }
  const richDoc: RichDoc = {
    type: "doc",
    content: blocks.length ? blocks : [{ type: "paragraph" }],
  };
  return {
    version: 2,
    brand,
    blocks: [{ id: newId(), type: "text", doc: richDoc }],
  };
}

/** Extracts plain text for excerpts, word counts, and reading time using the existing Newsletter renderer. */
export function articleBlocksText(doc: EmailDocument, ministryName = ""): string {
  return renderEmail(doc, {
    unsubscribe: "https://preview.example.test/unsubscribe",
    preview: true,
    firstName: "",
    ministryName,
    sentOn: new Date(0),
    images: new Map(),
  }).text;
}

/** Collects every fileId referenced by blocks or cover in a block-based article. */
export function articleBlocksImageIds(doc: EmailDocument): string[] {
  return documentFileIds(doc);
}
