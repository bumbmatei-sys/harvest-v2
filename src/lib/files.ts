import { sharedMessage } from "../i18n/errors";
import { z } from "zod";

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const FILE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"] as const;
const FILE_EXTENSIONS: Record<typeof FILE_MIME_TYPES[number], readonly string[]> = {
  "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"], "image/webp": ["webp"],
  "application/pdf": ["pdf"], "text/plain": ["txt"],
};
const IMAGE_MIME_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
  "image/x-webp": "image/webp",
};
const UNSAFE_NAME_CHARS = /[\x00-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069/\\]/g;

/** Lowercase, strip parameters, and map common browser/phone image MIME aliases to canonical types. */
export function normalizeImageMime(mime: string): string {
  const clean = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  return IMAGE_MIME_ALIASES[clean] ?? clean;
}

/** Detect JPEG, PNG, or WebP from leading file bytes. Matches server magic-byte inspection. */
export function sniffImageMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return "image/webp";
  return null;
}

/** The same for a file of any accepted kind that has a mark of its own; text has none. */
export function sniffFileMime(bytes: Uint8Array): Exclude<typeof FILE_MIME_TYPES[number], "text/plain"> | null {
  return sniffImageMime(bytes) ?? (String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-" ? "application/pdf" : null);
}

export function filenameMatchesMime(name: string, mime: string) {
  const extension = name.includes(".") ? name.split(".").at(-1)?.toLowerCase() : undefined;
  return FILE_EXTENSIONS[mime as typeof FILE_MIME_TYPES[number]]?.includes(extension ?? "") ?? false;
}

/** Ensure an uploaded filename is sanitized and has an extension matching its canonical MIME type. */
export function normalizeFilename(name: string, mime: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const cleaned = base.replace(UNSAFE_NAME_CHARS, "").trim();
  const extensions = FILE_EXTENSIONS[mime as typeof FILE_MIME_TYPES[number]];
  if (!extensions?.length) return (cleaned || "file").slice(0, 200);
  if (cleaned && cleaned.length <= 200 && filenameMatchesMime(cleaned, mime)) return cleaned;
  const ext = extensions[0];
  const stem = (cleaned.replace(/\.[^.]+$/, "").trim() || (mime.startsWith("image/") ? "image" : "file")).slice(0, 200 - ext.length - 1);
  return `${stem}.${ext}`;
}
export const normalizeImageFilename = normalizeFilename;
export const uploadInput = z.object({
  name: z.string().trim().min(1).max(200).refine((name) => !/[\x00-\x1f\x7f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069/\\]/.test(name), sharedMessage("Errors.useAFilenameWithoutPathsOrControlCharacters")),
  mime: z.enum(FILE_MIME_TYPES),
  size: z.number().int().positive().max(MAX_FILE_SIZE),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
  visibility: z.enum(["private", "public"]).default("private"),
}).strict().refine(({ name, mime }) => filenameMatchesMime(name, mime), { message: sharedMessage("Errors.theFilenameExtensionMustMatchTheFileType"), path: ["name"] });
export type UploadInput = z.infer<typeof uploadInput>;

// Neither a filename nor a client-provided path participates in the object key.
export function fileKey(tenantId: string, fileId: string) {
  return `workspaces/${z.uuid().parse(tenantId)}/files/${z.uuid().parse(fileId)}`;
}
export function publicFilePath(tenantId: string, fileId: string) {
  return `/api/files/public/${z.uuid().parse(tenantId)}/${z.uuid().parse(fileId)}`;
}
