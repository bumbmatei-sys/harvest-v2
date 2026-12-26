import { z } from "zod";
import { emailColors } from "./email-theme-registry";
import { emailParts } from "./parts";
import type { EmailPart } from "./parts/define";
import { optionalUrl, text, alt, picture, type Picture } from "./schema";

/** Newsletter email document (version 2): a list of blocks plus the ministry brand kit, rendered by `renderEmail`. Each block is one file in `parts/`. */
export { httpsUrl, artIds, rowColors, rowFronts, rowIcons, type ArtId, type AvatarColor, type Picture, type Row, type RowColor, type RowIcon } from "./schema";
export { richParagraphs } from "./rich";

export const fontIds = ["helvetica", "georgia", "trebuchet", "verdana", "palatino", "tahoma"] as const;
export type FontId = (typeof fontIds)[number];
export const fontStacks: Record<FontId, string> = {
  helvetica: "Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif", georgia: "Georgia,'Times New Roman',serif",
  trebuchet: "'Trebuchet MS',Helvetica,Arial,sans-serif", verdana: "Verdana,Geneva,sans-serif",
  palatino: "Palatino,'Palatino Linotype','Book Antiqua',serif", tahoma: "Tahoma,Geneva,sans-serif",
};
export const buttonStyles = ["solid", "outline"] as const;
export const buttonRadii = ["square", "soft", "pill"] as const;
export const radiusPx = { square: 0, soft: 6, pill: 999 } as const;

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform(value => value.toLowerCase());

export const brandKitSchema = z.object({
  logoUrl: optionalUrl, primary: color, accent: color, canvas: color, font: z.enum(fontIds),
  buttonStyle: z.enum(buttonStyles), buttonRadius: z.enum(buttonRadii), address: text(300),
}).strict();
export type BrandKit = z.infer<typeof brandKitSchema>;
export const defaultBrand: BrandKit = {
  logoUrl: "", primary: emailColors.defaultPrimary, accent: emailColors.defaultAccent, canvas: emailColors.defaultCanvas, font: "helvetica",
  buttonStyle: "solid", buttonRadius: "pill", address: "",
};
/** A stored email whose brand details are missing or partial, completed with the plain defaults. */
export const withBrand = <T extends { brand?: Partial<BrandKit> }>(doc: T) => ({ ...doc, brand: { ...defaultBrand, ...doc.brand } });

const [first, ...rest] = emailParts.map((part) => part.schema);
export const blockSchema = z.discriminatedUnion("type", [first!, ...rest] as unknown as [(typeof emailParts)[number]["schema"], ...(typeof emailParts)[number]["schema"][]]);
export type EmailBlock = z.infer<(typeof emailParts)[number]["schema"]>;
export type BlockType = EmailBlock["type"];
export const blockTypes: readonly BlockType[] = emailParts.map((part) => part.type as BlockType);
/** The definition of a block's type (its settings, its words and how it is drawn). */
export const partOf = (type: BlockType) => emailParts.find((part) => part.type === type) as unknown as EmailPart;

export const coverSchema = z.object({ imageUrl: optionalUrl, ...picture, alt }).strict();
export type EmailCover = z.infer<typeof coverSchema>;

/** Every picture a block holds (the thumbnail for a video). */
export const blockPictures = (block: EmailBlock): Picture[] => partOf(block.type).pictures?.(block as never) ?? [];
/** Links the writer gave words to. */
export const blockLinks = (block: EmailBlock) => partOf(block.type).links?.(block as never) ?? [];
/** Alt text is required for uploaded images and the image block, unless the image is marked decorative. Older linked images only warn (inbox check). */
export function pictureNeedsAlt(picture: Picture, always: boolean) {
  const has = Boolean(picture.fileId || picture.imageUrl);
  return has && (always || Boolean(picture.fileId)) && !picture.decorative && !picture.alt.trim();
}
/** Every uploaded image the document refers to (cover and blocks), once each. */
export function documentFileIds(doc: Pick<EmailDocument, "cover" | "blocks">) {
  const ids = new Set<string>();
  if (doc.cover?.fileId) ids.add(doc.cover.fileId);
  for (const block of doc.blocks) for (const picture of blockPictures(block)) if (picture.fileId) ids.add(picture.fileId);
  return [...ids];
}

export const emailDocumentSchema = z.object({ version: z.literal(2), brand: brandKitSchema, cover: coverSchema.optional(), blocks: z.array(blockSchema).min(1).max(50) }).strict()
  .refine(doc => JSON.stringify(doc).length <= 100_000 && new Set(doc.blocks.map(block => block.id)).size === doc.blocks.length)
  .refine(doc => !(doc.cover && pictureNeedsAlt(doc.cover, false)) && doc.blocks.every(block => blockPictures(block).every(picture => !pictureNeedsAlt(picture, block.type === "image"))),
    { message: "Image description required" });
export type EmailDocument = z.infer<typeof emailDocumentSchema>;

export const isEmailDocument = (value: unknown): value is EmailDocument => typeof value === "object" && value !== null && !Array.isArray(value) && (value as { version?: unknown }).version === 2;

export function newId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "b" + Array.from(bytes, byte => byte.toString(36).padStart(2, "0")).join("").slice(0, 12);
}

/** A block with its defaults; copy comes from the caller (the message catalogue) so nothing user-facing is hard-coded here. */
export function newBlock(type: BlockType, copy: Record<string, string>, id = newId()): EmailBlock {
  return partOf(type).create(id, (key) => copy[key] ?? "") as unknown as EmailBlock;
}

export function moveBlock<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
