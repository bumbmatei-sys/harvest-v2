/** Pure helpers for reusing the stabilized Newsletter EmailDocument block schema inside Writing (Point 40).
 *  Zero second block schema: all block definitions, validation, and rendering come from src/lib/email/. */
import type { DocContent } from "./docs";
import { defaultBrand, documentFileIds, newId, type BrandKit, type EmailBlock, type EmailDocument } from "./email/blocks";
import { renderEmail } from "./email/render";
import type { RichBlock, RichDoc } from "./rich-text";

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

/** Extracts plain text for excerpts, word counts, and reading time using the existing Newsletter renderer (excluding email footer). */
export function articleBlocksText(doc: EmailDocument, ministryName = ""): string {
  return renderEmail(doc, {
    unsubscribe: "https://preview.example.test/unsubscribe",
    preview: true,
    firstName: "",
    ministryName,
    sentOn: new Date(0),
    images: new Map(),
  }).bodyText;
}

/** Renders block-based article body content using the shared Newsletter renderer without the email unsubscribe footer. An article has no unsubscribe page, so
 *  Harvest's own pictures come from this page (`allowBlogPaths`), from `assetOrigin`, or are left out: never from the stand-in address below. */
export function renderArticleBlocks(
  doc: EmailDocument,
  options: { ministryName?: string; images?: ReadonlyMap<string, string>; preview?: boolean; allowBlogPaths?: boolean; assetOrigin?: string | null; sentOn?: Date } = {},
) {
  const rendered = renderEmail(doc, {
    unsubscribe: "https://preview.example.test/unsubscribe",
    preview: options.preview ?? false,
    allowBlogPaths: options.allowBlogPaths ?? false,
    assetOrigin: options.assetOrigin ?? null,
    firstName: "",
    ministryName: options.ministryName ?? "",
    sentOn: options.sentOn ?? new Date(0),
    images: options.images ?? new Map(),
  });
  const bodyHtml = rendered.parts.filter(Boolean).join("");
  return { parts: rendered.parts, bodyHtml, text: rendered.bodyText, css: rendered.css, night: rendered.night };
}

/** Scopes Newsletter renderer CSS and dark-mode overrides to a container (e.g. `[data-blog-blocks]`) so rules never leak onto page chrome. */
export function scopeArticleBlocksCss(css: string, night: string, scope = "[data-blog-blocks]"): string {
  const scopedCss = css.replace(/(^|[{}])(\.em-[a-z0-9_-]+)/gi, `$1${scope} $2`);
  const darkClass = night.replace(/(^|\})(\.em-[a-z0-9_-]+)/gi, `$1.dark ${scope} $2`);
  const darkMedia = night.replace(/(^|\})(\.em-[a-z0-9_-]+)/gi, `$1:root:not(.light) ${scope} $2`);
  return `${scopedCss}${darkClass}@media (prefers-color-scheme:dark){${darkMedia}}`;
}

/** Collects every fileId referenced by blocks or cover in a block-based article. */
export function articleBlocksImageIds(doc: EmailDocument): string[] {
  return documentFileIds(doc);
}

/** Finds the nearest text block ID before (-1) or after (+1) the given block ID for cross-block keyboard navigation. */
export function adjacentTextBlockId(blocks: readonly EmailBlock[], fromId: string, direction: -1 | 1): string | null {
  const start = blocks.findIndex((block) => block.id === fromId);
  if (start < 0) return null;
  for (let i = start + direction; i >= 0 && i < blocks.length; i += direction) {
    if (blocks[i]!.type === "text") return blocks[i]!.id;
  }
  return null;
}

/** Removes a bare "/" trigger from the specified paragraph only when its sole content is "/". */
export function stripBareSlashAt(doc: RichDoc, paragraphIndex: number): RichDoc {
  const target = doc.content[paragraphIndex];
  if (!target || target.type !== "paragraph") return doc;
  const text = (target.content ?? []).map((node) => (node.type === "text" ? node.text : null));
  if (text.some((part) => part === null) || text.join("") !== "/") return doc;
  return {
    ...doc,
    content: doc.content.map((node, index) => (index === paragraphIndex ? { type: "paragraph" } : node)),
  };
}
