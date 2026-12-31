import { normalizeImageFilename, normalizeImageMime } from "./files";

/**
 * A picture re-encoded on the device before it is uploaded, so nothing a camera hides in it (place, device, time) leaves the phone. Every upload of a
 * picture that can become public goes through here. Other files pass unchanged. A picture the browser cannot open is refused (throws), never sent as is.
 */
const pictures = ["image/jpeg", "image/png", "image/webp"];
/** No wider or taller than this: larger than any screen shows, and within what the newsletter accepts. */
export const publicPictureEdge = 4000;
const endings: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type PublicPictureErrorCode = "DECODE" | "CANVAS" | "ENCODE" | "UNSUPPORTED_OUTPUT";

export class PublicPictureError extends Error {
  readonly code: PublicPictureErrorCode;
  constructor(code: PublicPictureErrorCode, options?: { cause?: unknown }) {
    super(code, options);
    this.name = "PublicPictureError";
    this.code = code;
  }
}

/** The picture opens, but it is over a limit the caller gave: too large to work with here, or not to be made small enough. */
export class PictureLimitError extends Error {
  constructor(readonly limit: "pixels" | "bytes") { super(limit); this.name = "PictureLimitError"; }
}

/**
 * A JPEG a browser has just written, without its APP13 and comment blocks: an iPhone may add an empty APP13 of its own, and the server refuses any. Only
 * those whole blocks go; the picture's data is not touched. Anything that is not a JPEG comes back as it was.
 */
export async function withoutJpegNotes(picture: Blob): Promise<Blob> {
  if (picture.type !== "image/jpeg") return picture;
  const bytes = new Uint8Array(await picture.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return picture;
  const kept: Uint8Array<ArrayBuffer>[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff && bytes[at + 1] !== 0xda) {
    const next = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (bytes[at + 1] !== 0xed && bytes[at + 1] !== 0xfe) kept.push(bytes.subarray(at, next));
    at = next;
  }
  kept.push(bytes.subarray(at));
  return new Blob(kept, { type: picture.type });
}

export async function withoutHiddenData(file: File, edge: number = publicPictureEdge, { maxBytes = Infinity, maxPixels = Infinity }: { /** What the result may weigh. */ maxBytes?: number; /** How large a picture may be opened. */ maxPixels?: number } = {}): Promise<File> {
  const inputMime = normalizeImageMime(file.type);
  if (!pictures.includes(inputMime)) return file;
  // "from-image" turns the picture the way the camera meant before that note is dropped.
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (cause) {
    throw new PublicPictureError("DECODE", { cause });
  }
  try {
    if (bitmap.width * bitmap.height > maxPixels) throw new PictureLimitError("pixels");
    let scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height)), out: Blob | null = null;
    // Drawn again smaller while it is over the limit: a PNG has no quality to lower, and a photo kept as PNG can weigh more than it did.
    for (let turn = 0; turn < 5; turn += 1) {
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
      const context = canvas.getContext("2d");
      if (!context) throw new PublicPictureError("CANVAS");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // A large result is tried again at lower quality; PNG has no quality and stays as drawn.
      for (const quality of [0.92, 0.8, 0.65]) {
        out = await new Promise<Blob | null>((done) => canvas.toBlob(done, inputMime, quality));
        if (!out || out.size <= Math.min(file.size, maxBytes) || inputMime === "image/png") break;
      }
      if (!out) throw new PublicPictureError("ENCODE");
      if (out.size <= maxBytes) break;
      scale *= Math.min(0.8, Math.sqrt(maxBytes / out.size) * 0.95);
    }
    if (!out) throw new PublicPictureError("ENCODE");
    if (out.size > maxBytes) throw new PictureLimitError("bytes");
    out = await withoutJpegNotes(out);
    // A browser that cannot write this type answers with another one (PNG): the name follows what was written.
    const outMime = normalizeImageMime(out.type);
    if (!endings[outMime]) throw new PublicPictureError("UNSUPPORTED_OUTPUT");
    const name = normalizeImageFilename(file.name, outMime);
    return new File([out], name, { type: outMime });
  } finally { bitmap.close(); }
}

/**
 * The tags a picture carries that say nothing about who, where, when or with what: how to turn it, its resolution, size and colour space. A browser writes
 * such a block itself. Any other tag counts as a note.
 */
const harmlessTags = new Set([0x0100, 0x0101, 0x0102, 0x0106, 0x0112, 0x0115, 0x011a, 0x011b, 0x011c, 0x0128, 0x0213, 0x8769, 0x9000, 0x9101, 0xa000, 0xa001, 0xa002, 0xa003, 0xa406]);
/** An EXIF block (TIFF layout) holding nothing but harmless tags. Anything unreadable is not plain. */
function plainExif(block: Uint8Array): boolean {
  if (block[0] === 0x45 && block[1] === 0x78) block = block.subarray(6); // "Exif\0\0"
  const view = new DataView(block.buffer, block.byteOffset, block.byteLength);
  const little = block[0] === 0x49 && block[1] === 0x49;
  if (!little && !(block[0] === 0x4d && block[1] === 0x4d)) return false;
  const table = (at: number, depth: number): boolean => {
    const count = view.getUint16(at, little);
    for (let index = 0; index < count; index += 1) {
      const entry = at + 2 + index * 12, tag = view.getUint16(entry, little);
      if (!harmlessTags.has(tag)) return false;
      if (tag === 0x8769 && (depth > 0 || !table(view.getUint32(entry + 8, little), depth + 1))) return false;
    }
    // A second table holds a small copy of the picture, which may show what was cut away.
    return depth > 0 || view.getUint32(at + 2 + count * 12, little) === 0;
  };
  try { return view.getUint16(2, little) === 42 && table(view.getUint32(4, little), 0); } catch { return false; }
}

/** Whether a stored picture still carries notes a camera or editor wrote (place, maker, time, XMP, comments, text chunks). Unknown layouts count as carrying them. */
export function hasHiddenData(bytes: Uint8Array): boolean {
  const word = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  const long = (at: number, little: boolean) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, little);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 4 <= bytes.length;) {
      if (bytes[at] !== 0xff) return true;
      const marker = bytes[at + 1];
      // From the start of the scan on there is only picture data.
      if (marker === 0xda) return false;
      const length = (bytes[at + 2] << 8) | bytes[at + 3];
      if (marker === 0xfe || marker === 0xed || (marker === 0xe1 && !(word(at + 4, 4) === "Exif" && plainExif(bytes.subarray(at + 4, at + 2 + length))))) return true;
      at += 2 + length;
    }
    return true;
  }
  if (word(1, 3) === "PNG") {
    for (let at = 8; at + 12 <= bytes.length; at += 12 + long(at, false)) {
      const name = word(at + 4, 4);
      if (["tEXt", "iTXt", "zTXt", "tIME"].includes(name) || (name === "eXIf" && !plainExif(bytes.subarray(at + 8, at + 8 + long(at, false))))) return true;
    }
    return false;
  }
  if (word(0, 4) === "RIFF" && word(8, 4) === "WEBP") {
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = long(at + 4, true);
      if (word(at, 4) === "XMP " || (word(at, 4) === "EXIF" && !plainExif(bytes.subarray(at + 8, at + 8 + size)))) return true;
      at += 8 + size + (size % 2);
    }
    return false;
  }
  return true;
}
