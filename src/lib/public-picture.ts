/**
 * A picture re-encoded on the device before it is uploaded, so nothing a camera hides in it (place, device, time) leaves the phone. Every upload of a
 * picture that can become public goes through here. Other files pass unchanged. A picture the browser cannot open is refused (throws), never sent as is.
 */
const pictures = ["image/jpeg", "image/png", "image/webp"];
/** No wider or taller than this: larger than any screen shows, and within what the newsletter accepts. */
export const publicPictureEdge = 4000;
const endings: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function withoutHiddenData(file: File): Promise<File> {
  if (!pictures.includes(file.type)) return file;
  // "from-image" turns the picture the way the camera meant before that note is dropped.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, publicPictureEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    const context = canvas.getContext("2d");
    if (!context) throw new Error();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let out: Blob | null = null;
    // A large result is tried again at lower quality; PNG has no quality and stays as drawn.
    for (const quality of [0.92, 0.8, 0.65]) {
      out = await new Promise<Blob | null>((done) => canvas.toBlob(done, file.type, quality));
      if (!out || out.size <= file.size || file.type === "image/png") break;
    }
    if (!out) throw new Error();
    // A browser that cannot write this type answers with another one (PNG): the name follows what was written.
    const ending = endings[out.type];
    if (!ending) throw new Error();
    const name = out.type === file.type ? file.name : `${file.name.replace(/\.[^.]*$/, "")}.${ending}`;
    return new File([out], name, { type: out.type });
  } finally { bitmap.close(); }
}

/** Whether a stored picture still carries notes a camera or editor wrote (EXIF, XMP, comments, text chunks). Unknown layouts count as carrying them. */
export function hasHiddenData(bytes: Uint8Array): boolean {
  const word = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  const long = (at: number, little: boolean) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at, little);
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 4 <= bytes.length;) {
      if (bytes[at] !== 0xff) return true;
      const marker = bytes[at + 1];
      // From the start of the scan on there is only picture data.
      if (marker === 0xda) return false;
      if (marker === 0xfe || marker === 0xe1 || marker === 0xed) return true;
      at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    }
    return true;
  }
  if (word(1, 3) === "PNG") {
    for (let at = 8; at + 12 <= bytes.length; at += 12 + long(at, false)) if (["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(word(at + 4, 4))) return true;
    return false;
  }
  if (word(0, 4) === "RIFF" && word(8, 4) === "WEBP") {
    for (let at = 12; at + 8 <= bytes.length;) {
      if (["EXIF", "XMP "].includes(word(at, 4))) return true;
      const size = long(at + 4, true);
      at += 8 + size + (size % 2);
    }
    return false;
  }
  return true;
}
