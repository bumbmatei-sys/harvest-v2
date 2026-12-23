import { describe, expect, it } from "vitest";
import { hasHiddenData } from "../../src/lib/public-picture";

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((part) => typeof part === "string" ? [...Buffer.from(part, "latin1")] : part));
describe("notes hidden in a stored picture", () => {
  it("finds EXIF and comments in a JPEG and nothing in a plain one", () => {
    expect(hasHiddenData(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2]))).toBe(false);
    expect(hasHiddenData(bytes([0xff, 0xd8, 0xff, 0xe1, 0, 8], "Exif\0\0", [0xff, 0xda, 0, 2]))).toBe(true);
    expect(hasHiddenData(bytes([0xff, 0xd8, 0xff, 0xfe, 0, 4], "hi"))).toBe(true);
  });
  it("reads PNG and WebP chunks, and counts what it cannot read as carrying notes", () => {
    const chunk = (name: string) => bytes([0, 0, 0, 0], name, [0, 0, 0, 0]);
    expect(hasHiddenData(bytes([0x89], "PNG\r\n\x1a\n", [...chunk("IHDR"), ...chunk("IEND")]))).toBe(false);
    expect(hasHiddenData(bytes([0x89], "PNG\r\n\x1a\n", [...chunk("eXIf"), ...chunk("IEND")]))).toBe(true);
    expect(hasHiddenData(bytes("RIFF", [0, 0, 0, 0], "WEBPVP8 ", [0, 0, 0, 0]))).toBe(false);
    expect(hasHiddenData(bytes("RIFF", [0, 0, 0, 0], "WEBPEXIF", [0, 0, 0, 0]))).toBe(true);
    expect(hasHiddenData(bytes("GIF89a"))).toBe(true);
  });
});
