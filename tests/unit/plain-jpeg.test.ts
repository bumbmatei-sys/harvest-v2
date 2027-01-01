import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { parsePlainJpeg, stripJpegMetadata } from "../../src/lib/plain-jpeg";

const limits = { edge: 512, bytes: 256 * 1024 };
const picture = (options: { progressive?: boolean; size?: number } = {}) => sharp({ create: { width: options.size ?? 64, height: options.size ?? 64, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 40 } } }).jpeg({ progressive: options.progressive }).toBuffer();
/** A block put right after the start mark. */
const withBlock = (jpeg: Buffer, marker: number, data: string) => Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, marker, 0, data.length + 2]), Buffer.from(data, "latin1"), jpeg.subarray(2)]);
const parse = (bytes: Buffer) => parsePlainJpeg(new Uint8Array(bytes), limits);

describe("a profile photo sent as JPEG", () => {
  it.each([false, true])("takes a plain picture (progressive %j)", async (progressive) => {
    const plain = Buffer.from(stripJpegMetadata(new Uint8Array(await picture({ progressive })))!);
    expect(parse(plain)).toEqual({ width: 64, height: 64, bytes: plain.length });
    expect((await sharp(plain).metadata()).width).toBe(64);
  });
  it.each([["EXIF with a place", 0xe1, "Exif\0\0GPS-48.137N"], ["XMP", 0xe1, "http://ns.adobe.com/xap/1.0/\0<x/>"], ["a colour profile", 0xe2, "ICC_PROFILE\0\x01\x01data"], ["a comment", 0xfe, "taken at home"], ["another block", 0xed, "Photoshop"]])(
    "refuses %s, and rebuilding the picture takes it out", async (_, marker, data) => {
      const noted = withBlock(await picture(), marker, data);
      expect(parse(noted)).toBeNull();
      const plain = Buffer.from(stripJpegMetadata(new Uint8Array(noted))!);
      expect(plain.includes(data)).toBe(false);
      expect(parse(plain)).not.toBeNull();
    });
  it("refuses bytes after the end, a second picture, a small copy in the header, too large a side and anything else", async () => {
    const plain = Buffer.from(stripJpegMetadata(new Uint8Array(await picture()))!);
    expect(parse(Buffer.concat([plain, Buffer.from("GPS-48.137N")]))).toBeNull();
    expect(parse(Buffer.concat([plain, plain]))).toBeNull();
    expect(parse(withBlock(plain.subarray(0) as Buffer, 0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\x01\x01abc"))).toBeNull();
    expect(parse(Buffer.from(stripJpegMetadata(new Uint8Array(await picture({ size: 513 })))!))).toBeNull();
    expect(parse(plain.subarray(0, plain.length - 2) as Buffer)).toBeNull();
    expect(parse(await sharp(plain).png().toBuffer())).toBeNull();
  });
});

describe("a JPEG with very many scans", () => {
  it("is refused past twenty", async () => {
    const plain = Buffer.from(stripJpegMetadata(new Uint8Array(await picture()))!);
    // The scan, from its header to the end mark, repeated.
    const at = plain.indexOf(Buffer.from([0xff, 0xda]));
    const repeated = (times: number) => Buffer.concat([plain.subarray(0, at), ...Array.from({ length: times }, () => plain.subarray(at, plain.length - 2)), plain.subarray(plain.length - 2)]);
    expect(parse(repeated(20))).not.toBeNull();
    expect(parse(repeated(21))).toBeNull();
  });
});
