import { constants, inflateSync } from "node:zlib";

const streamLimit = 8_000_000;
/** The page total a page-tree node states, or 0 for any other object. */
const treeCount = (object: string) => (/\/Type\s*\/Pages(?![A-Za-z])/.test(object) ? Number(/\/Count\s+(\d{1,6})/.exec(object)?.[1] ?? 0) : 0);

/**
 * How many pages a PDF has, read on the server without the reader library (it stays out of the server build): the largest total its page tree
 * states, also inside compressed object streams. 0 when that cannot be read (an encrypted or unusual file), which allows no pictures.
 */
export function pdfPageCount(data: Uint8Array): number {
  const text = Buffer.from(data).toString("latin1");
  if (!text.startsWith("%PDF-") || /\/Encrypt\s/.test(text)) return 0;
  let most = 0;
  for (const object of text.split("endobj")) {
    const at = object.indexOf("stream");
    most = Math.max(most, treeCount(at < 0 ? object : object.slice(0, at)));
    const first = Number(/\/First\s+(\d+)/.exec(object)?.[1] ?? 0);
    if (at < 0 || !first || !/\/Type\s*\/ObjStm/.test(object) || !/\/FlateDecode/.test(object)) continue;
    const from = at + (object[at + 6] === "\r" ? 8 : 7), to = object.lastIndexOf("endstream");
    try {
      const inside = inflateSync(Buffer.from(object.slice(from, to), "latin1"), { maxOutputLength: streamLimit, finishFlush: constants.Z_SYNC_FLUSH }).toString("latin1");
      // The stream's head lists "number offset" pairs; each object starts at its offset after it.
      const offsets = inside.slice(0, first).trim().split(/\s+/).map(Number).filter((_, index) => index % 2 === 1);
      offsets.forEach((offset, index) => { most = Math.max(most, treeCount(inside.slice(first + offset, index + 1 < offsets.length ? first + offsets[index + 1] : undefined))); });
    } catch { /* a stream that does not open states nothing */ }
  }
  return most;
}
