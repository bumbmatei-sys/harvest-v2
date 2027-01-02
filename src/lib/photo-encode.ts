import { stripJpegMetadata } from "./plain-jpeg";
import { photoMaxBytes, stripWebpMetadata } from "./webp";

/**
 * Prepares the profile photo in the browser: a centred square crop at 256 px on a flat background (so no alpha), encoded as WebP, or as a JPEG where the
 * browser cannot write WebP (an iPhone's answers with another type). Either is rebuilt with nothing but the picture in it; the server accepts only what
 * src/lib/webp.ts or src/lib/plain-jpeg.ts parses. `unsupported` when the browser can write neither.
 */
export const photoEdge = 256;
/** Why a photo could not be prepared; the screen maps each to its own message. */
export const photoFailure = { unsupported: 1, unreadable: 2, tooLarge: 3 } as const;
export type PhotoFailure = typeof photoFailure[keyof typeof photoFailure];
export class PhotoEncodeError extends Error {
  constructor(readonly reason: PhotoFailure) { super(String(reason)); }
}
export type PhotoCanvas = { width: number; height: number; getContext(kind: "2d"): { fillStyle: string; fillRect(x: number, y: number, w: number, h: number): void; drawImage(image: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void } | null; toBlob(done: (blob: Blob | null) => void, type: string, quality: number): void };
export type PhotoDeps = { /** Rewrites the encoded bytes as a plain picture (default: src/lib/webp.ts, src/lib/plain-jpeg.ts). */ clean?(bytes: Uint8Array): Uint8Array | null; background(): string; decode(file: Blob): Promise<{ width: number; height: number; source: unknown; close?: () => void }>; canvas(): PhotoCanvas };

// The flattening colour is the theme's page background, read from its token, so the photo has no alpha.
const browser: PhotoDeps = {
  background: () => getComputedStyle(document.documentElement).getPropertyValue("--background").trim() || "Canvas",
  async decode(file) { const bitmap = await createImageBitmap(file); return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() }; },
  canvas: () => Object.assign(document.createElement("canvas"), { width: photoEdge, height: photoEdge }) as unknown as PhotoCanvas,
};

export async function encodeProfilePhoto(file: Blob, deps: PhotoDeps = browser): Promise<Blob> {
  const image = await deps.decode(file).catch(() => { throw new PhotoEncodeError(photoFailure.unreadable); });
  try {
    const canvas = deps.canvas(), context = canvas.getContext("2d");
    if (!context || !image.width || !image.height) throw new PhotoEncodeError(photoFailure.unreadable);
    const side = Math.min(image.width, image.height);
    context.fillStyle = deps.background();
    context.fillRect(0, 0, photoEdge, photoEdge);
    context.drawImage(image.source, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, photoEdge, photoEdge);
    let type: "image/webp" | "image/jpeg" = "image/webp";
    const write = (quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
    for (const quality of [0.85, 0.7, 0.5]) {
      let blob = await write(quality);
      if (type === "image/webp" && blob?.type !== type) { type = "image/jpeg"; blob = await write(quality); }
      if (!blob || blob.type !== type) throw new PhotoEncodeError(photoFailure.unsupported);
      // A browser wraps the picture in headers of its own (a colour profile among them); only the picture itself is kept.
      const plain = (deps.clean ?? (type === "image/webp" ? stripWebpMetadata : stripJpegMetadata))(new Uint8Array(await blob.arrayBuffer()));
      if (!plain) throw new PhotoEncodeError(photoFailure.unsupported);
      if (plain.length <= photoMaxBytes) return new Blob([plain as BlobPart], { type });
    }
    throw new PhotoEncodeError(photoFailure.tooLarge);
  } finally { image.close?.(); }
}
