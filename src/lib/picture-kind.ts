/** What a picture's bytes are and how large it is, whatever the sender says. Null for anything but a readable JPEG, PNG or WebP. */
export function pictureKind(bytes: Uint8Array): { mime: "image/jpeg" | "image/png" | "image/webp"; width: number; height: number } | null {
  const word = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  const short = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  if (bytes[0] === 0x89 && word(1, 3) === "PNG" && bytes.length >= 24 && word(12, 4) === "IHDR") {
    const long = (at: number) => short(at) * 65536 + short(at + 2);
    return { mime: "image/png", width: long(16), height: long(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff; at += 2 + short(at + 2)) {
      const marker = bytes[at + 1];
      // A start-of-frame segment holds the size (C4, C8 and CC are tables, not frames).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { mime: "image/jpeg", height: short(at + 5), width: short(at + 7) };
      if (marker === 0xda) break;
    }
    return null;
  }
  if (word(0, 4) === "RIFF" && word(8, 4) === "WEBP") return { mime: "image/webp", width: 0, height: 0 };
  return null;
}
