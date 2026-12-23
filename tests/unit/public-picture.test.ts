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
  it("lets through the small block a browser writes itself and catches place, maker, time and a thumbnail", () => {
    const short = (value: number) => [value >> 8, value & 255], long = (value: number) => [0, 0, ...short(value)];
    const exif = (tags: number[], next = 0) => bytes("Exif\0\0MM", short(42), long(8), short(tags.length), tags.flatMap((tag) => [...short(tag), ...short(3), ...long(1), ...long(1)]), long(next));
    const jpeg = (block: Uint8Array) => bytes([0xff, 0xd8, 0xff, 0xe1, ...short(block.length + 2)], [...block], [0xff, 0xda, 0, 2]);
    expect(hasHiddenData(jpeg(exif([0x0112, 0x011a, 0x011b, 0x0128])))).toBe(false);
    for (const note of [0x8825, 0x010f, 0x0132]) expect(hasHiddenData(jpeg(exif([0x0112, note])))).toBe(true);
    expect(hasHiddenData(jpeg(exif([0x0112], 200)))).toBe(true);
  });
});
