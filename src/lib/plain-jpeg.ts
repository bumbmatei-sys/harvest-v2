/**
 * A JPEG with nothing but a picture in it, for the profile photo of a browser that cannot write WebP (an iPhone's). Accepted: the start mark, an optional
 * JFIF header without a small copy of the picture, the tables, one frame, its scan data and the end mark, with nothing after it. No EXIF, XMP, colour
 * profile, comment or any other block, so no place, device or time can be in it: the same strictness as the WebP reader (webp.ts).
 */
export type JpegInfo = { width: number; height: number; bytes: number };

/** Quantisation and Huffman tables, restart interval, line count: what a picture needs to be drawn. */
const tables = new Set([0xdb, 0xc4, 0xdd]);
const mostScans = 20;
/** Baseline, extended and progressive frames: what browsers write. */
const frames = new Set([0xc0, 0xc1, 0xc2]);
const isJfif = (data: Uint8Array) => data.length === 14 && String.fromCharCode(...data.subarray(0, 5)) === "JFIF\0" && data[12] === 0 && data[13] === 0;

/** The blocks of a JPEG in order, each with its marker and bytes (marker included); null where the layout does not hold together. */
function blocks(bytes: Uint8Array): { marker: number; bytes: Uint8Array; data: Uint8Array }[] | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const found: { marker: number; bytes: Uint8Array; data: Uint8Array }[] = [];
  let at = 2;
  while (at + 2 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xd9) return at + 2 === bytes.length ? found : null;
    if (at + 4 > bytes.length) return null;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const data = bytes.subarray(at + 4, end);
    // After a scan header comes the picture itself, up to the next marker that is neither a stuffed byte nor a restart mark.
    if (marker === 0xda) while (end + 1 < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0 && !(bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) end += 1;
    found.push({ marker, bytes: bytes.subarray(at, end), data });
    at = end;
  }
  return null;
}

/** The picture's size when `input` is an acceptable photo; null for anything else. */
export function parsePlainJpeg(input: Uint8Array, limits: { edge: number; bytes: number }): JpegInfo | null {
  if (input.length > limits.bytes) return null;
  const all = blocks(input);
  if (!all) return null;
  let size: { width: number; height: number } | null = null, scans = 0;
  for (const [index, { marker, data }] of all.entries()) {
    if (marker === 0xe0) { if (index !== 0 || !isJfif(data)) return null; }
    else if (frames.has(marker)) {
      if (size || data.length < 6) return null;
      size = { height: (data[1] << 8) | data[2], width: (data[3] << 8) | data[4] };
    // A progressive picture has about ten scans; each one costs the viewer a pass over the whole picture.
    } else if (marker === 0xda) { if (!size || ++scans > mostScans) return null; }
    else if (!tables.has(marker)) return null;
  }
  if (!size || !scans || size.width < 1 || size.height < 1 || size.width > limits.edge || size.height > limits.edge) return null;
  return { ...size, bytes: input.length };
}

/** A browser-written JPEG without the blocks it adds around the picture (colour profile, EXIF, comments). The picture's data is not touched. Null when unreadable. */
export function stripJpegMetadata(input: Uint8Array): Uint8Array | null {
  const all = blocks(input);
  if (!all) return null;
  const kept = all.filter(({ marker, data }) => tables.has(marker) || frames.has(marker) || marker === 0xda || (marker === 0xe0 && isJfif(data)));
  const out = new Uint8Array(4 + kept.reduce((sum, block) => sum + block.bytes.length, 0));
  out.set([0xff, 0xd8]);
  let at = 2;
  for (const block of kept) { out.set(block.bytes, at); at += block.bytes.length; }
  out.set([0xff, 0xd9], at);
  return out;
}
