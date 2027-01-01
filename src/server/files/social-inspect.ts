import { createHash } from "node:crypto";
import { MAX_FILE_SIZE } from "../../lib/files";
import { pictureKind } from "../../lib/picture-kind";
import { mediaKind, type MediaMetadata } from "../../lib/social/media";
import { InvalidStoredFile } from "../storage/adapter";

// Checks a social upload from its stored bytes: size, checksum, what the first bytes say it is, and a picture's size. It needs nothing but a way to
// open the object, so it runs the same on either storage. Videos are not checked here: they stay "Media checking is not available yet".
const largest = 100 * 1024 * 1024;
/** A picture's size is in its first blocks; the server never keeps more of a file than this. */
const headBytes = 2 * 1024 * 1024;

const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], zip = [0x50, 0x4b, 0x03, 0x04], pdf = [0x25, 0x50, 0x44, 0x46, 0x2d];
const documents: Record<string, number[]> = {
  "application/msword": ole, "application/vnd.ms-powerpoint": ole,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": zip,
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": zip,
  "application/pdf": pdf,
};

export function inspectsSocialMedia(mime: string, size: number) {
  if (size > largest) return false;
  const kind = mediaKind(mime);
  if (kind === "video") return false;
  // A small PDF is read by the storage's own check, as before.
  return kind !== "document" || (mime in documents && (mime !== "application/pdf" || size > MAX_FILE_SIZE));
}

function picture(head: Uint8Array): { mime: string; width: number; height: number } | null {
  const word = (at: number, length: number) => String.fromCharCode(...head.subarray(at, at + length));
  const little = (at: number, length: number) => head.subarray(at, at + length).reduceRight((total, byte) => total * 256 + byte, 0);
  if (head.length >= 10 && (word(0, 6) === "GIF87a" || word(0, 6) === "GIF89a")) return { mime: "image/gif", width: little(6, 2), height: little(8, 2) };
  if (head.length >= 30 && word(0, 4) === "RIFF" && word(8, 4) === "WEBP") {
    const chunk = word(12, 4);
    if (chunk === "VP8X") return { mime: "image/webp", width: little(24, 3) + 1, height: little(27, 3) + 1 };
    if (chunk === "VP8 " && little(23, 3) === 0x2a019d) return { mime: "image/webp", width: little(26, 2) & 0x3fff, height: little(28, 2) & 0x3fff };
    if (chunk === "VP8L" && head[20] === 0x2f) { const bits = little(21, 4); return { mime: "image/webp", width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
    return null;
  }
  return pictureKind(head);
}

export async function inspectSocialMedia(open: (key: string) => Promise<ReadableStream<Uint8Array> | null>, file: { key: string; mime: string; size: number }):
  Promise<{ checksum: string; mime: string; size: number; metadata: MediaMetadata }> {
  const body = await open(file.key);
  // Not a verdict about the file: the confirm can be tried again.
  if (!body) throw new Error("FILE_UPLOAD_MISSING");
  const hash = createHash("sha256"), head = new Uint8Array(Math.min(file.size, headBytes)), reader = body.getReader();
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size < head.length) head.set(value.subarray(0, head.length - size), size);
      size += value.byteLength;
      if (size > file.size) throw new InvalidStoredFile("FILE_SIZE_MISMATCH");
      hash.update(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  if (size !== file.size) throw new InvalidStoredFile("FILE_SIZE_MISMATCH");
  const checksum = hash.digest("hex");
  if (mediaKind(file.mime) === "document") {
    const signature = documents[file.mime];
    if (!signature?.every((byte, at) => head[at] === byte)) throw new InvalidStoredFile("MEDIA_VERIFICATION_FAILED");
    return { checksum, mime: file.mime, size, metadata: {} };
  }
  const found = picture(head);
  if (!found) throw new InvalidStoredFile("MEDIA_VERIFICATION_FAILED");
  return { checksum, mime: found.mime, size, metadata: { width: found.width, height: found.height } };
}
