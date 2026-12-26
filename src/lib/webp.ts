/**
 * A strict reader for the profile photo. The browser resizes to 256 px and encodes WebP; the server stores nothing it has not parsed here.
 * Accepted: `RIFF <size> WEBP` followed by exactly one picture chunk (`VP8 ` lossy or `VP8L` lossless), optionally led by a `VP8X` header whose flags are all
 * zero (so no alpha, animation, EXIF, XMP or colour profile). The RIFF length must match the file, every chunk must fit, padding is zero, there are no
 * trailing bytes, and the picture is at most 512 px on a side and 256 KB. Anything else is refused.
 */
export const photoMaxBytes = 256 * 1024;
export const photoMaxEdge = 512;
export type WebpInfo = { width: number; height: number; bytes: number };

const text = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);
const u32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
const u24 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);

function picture(chunk: string, d: Uint8Array): { width: number; height: number } | null {
  if (chunk === "VP8 ") {
    // Frame tag: bit 0 = 0 for a key frame; then the start code 9d 01 2a and two 14-bit sizes (the top two bits are scaling, ignored).
    if (d.length < 10 || (d[0] & 1) !== 0 || d[3] !== 0x9d || d[4] !== 0x01 || d[5] !== 0x2a) return null;
    return { width: (d[6] | (d[7] << 8)) & 0x3fff, height: (d[8] | (d[9] << 8)) & 0x3fff };
  }
  if (d.length < 5 || d[0] !== 0x2f || (d[4] >> 5) !== 0) return null; // signature, then version 0 in the top three bits of the fifth byte
  return { width: 1 + (d[1] | ((d[2] & 0x3f) << 8)), height: 1 + ((d[2] >> 6) | (d[3] << 2) | ((d[4] & 0x0f) << 10)) };
}

/** The picture's size when `input` is an acceptable photo; null for anything else. */
export function parseProfileWebp(input: Uint8Array): WebpInfo | null {
  return parsePlainWebp(input, { edge: photoMaxEdge, bytes: photoMaxBytes });
}

/** The same strict reading with a caller's own limits (a picture sent with a Help report is larger than a profile photo). */
export function parsePlainWebp(input: Uint8Array, limits: { edge: number; bytes: number }): WebpInfo | null {
  const b = input, n = b.length;
  if (n < 20 || n > limits.bytes || n % 2 !== 0) return null;
  if (text(b, 0) !== "RIFF" || text(b, 8) !== "WEBP" || u32(b, 4) !== n - 8) return null;
  let at = 12, canvas: { width: number; height: number } | null = null, image: { width: number; height: number } | null = null, first = true;
  while (at < n) {
    if (at + 8 > n) return null;
    const kind = text(b, at), size = u32(b, at + 4), start = at + 8, end = start + size, next = end + (size & 1);
    if (end > n || next > n) return null;
    if (size & 1 && b[end] !== 0) return null;
    const data = b.subarray(start, end);
    if (kind === "VP8X") {
      // Only as the first chunk, once; every flag and reserved bit (and the three reserved bytes) must be zero.
      if (!first || size !== 10 || data[0] !== 0 || data[1] !== 0 || data[2] !== 0 || data[3] !== 0) return null;
      canvas = { width: u24(data, 4) + 1, height: u24(data, 7) + 1 };
    } else if (kind === "VP8 " || kind === "VP8L") {
      if (image) return null;
      image = picture(kind, data);
      if (!image) return null;
    } else return null;
    first = false;
    at = next;
  }
  if (at !== n || !image) return null;
  if (image.width < 1 || image.height < 1 || image.width > limits.edge || image.height > limits.edge) return null;
  if (canvas && (canvas.width !== image.width || canvas.height !== image.height)) return null;
  return { ...image, bytes: n };
}

/**
 * Rebuilds a browser-encoded WebP as a plain one: Chrome writes a `VP8X` header and an `ICCP` colour profile around the picture, which the server refuses.
 * Keeps only the single `VP8 ` or `VP8L` picture chunk in a fresh RIFF (the colour is read as sRGB, as for any picture without a profile). Null when the
 * input is not a WebP, has no picture, has more than one, or carries alpha or animation (the browser step paints an opaque background, so none is expected).
 */
export function stripWebpMetadata(input: Uint8Array): Uint8Array | null {
  const b = input, n = b.length;
  if (n < 20 || n > 4 * photoMaxBytes || text(b, 0) !== "RIFF" || text(b, 8) !== "WEBP" || u32(b, 4) !== n - 8) return null;
  let at = 12, picture: Uint8Array | null = null;
  while (at < n) {
    if (at + 8 > n) return null;
    const kind = text(b, at), size = u32(b, at + 4), start = at + 8, end = start + size, next = end + (size & 1);
    if (next > n) return null;
    if (kind === "VP8 " || kind === "VP8L") { if (picture) return null; picture = b.subarray(at, end + (size & 1)); }
    else if (kind === "ALPH" || kind === "ANIM" || kind === "ANMF") return null;
    else if (kind === "VP8X") { if (size !== 10 || (b[start] & 0x12) !== 0) return null; /* alpha 0x10 or animation 0x02 */ }
    at = next;
  }
  if (!picture) return null;
  const out = new Uint8Array(12 + picture.length);
  out.set(b.subarray(0, 4), 0);
  const length = 4 + picture.length;
  out[4] = length & 255; out[5] = (length >> 8) & 255; out[6] = (length >> 16) & 255; out[7] = (length >>> 24) & 255;
  out.set(b.subarray(8, 12), 8);
  out.set(picture, 12);
  if (picture.length % 2 !== 0) return null; // the chunk plus its zero pad is always even
  return out;
}
