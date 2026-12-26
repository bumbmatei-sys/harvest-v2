import { beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { parseProfileWebp, photoMaxBytes, stripWebpMetadata } from "../../src/lib/webp";

// The photo parser is the only gate between an upload and storage, so it is tested with files built to get past a careless check.
let lossy: Buffer, lossless: Buffer;
const le32 = (n: number) => Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]);
const chunk = (kind: string, data: Buffer) => Buffer.concat([Buffer.from(kind, "latin1"), le32(data.length), data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
const riff = (...chunks: Buffer[]) => { const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]); return Buffer.concat([Buffer.from("RIFF"), le32(body.length), body]); };
const chunksOf = (file: Buffer) => { const out: { kind: string; data: Buffer }[] = []; for (let at = 12; at < file.length;) { const size = file.readUInt32LE(at + 4); out.push({ kind: file.toString("latin1", at, at + 4), data: file.subarray(at + 8, at + 8 + size) }); at += 8 + size + (size & 1); } return out; };
const vp8x = (flags: number, w: number, h: number) => { const d = Buffer.alloc(10); d[0] = flags; d.writeUIntLE(w - 1, 4, 3); d.writeUIntLE(h - 1, 7, 3); return chunk("VP8X", d); };

beforeAll(async () => {
  lossy = await sharp({ create: { width: 256, height: 256, channels: 3, background: "#336699" } }).webp({ quality: 70 }).toBuffer();
  lossless = await sharp({ create: { width: 64, height: 32, channels: 3, background: "#aa5533" } }).webp({ lossless: true }).toBuffer();
});

describe("profile WebP parser", () => {
  it("accepts a plain lossy and a plain lossless picture and reports their size", () => {
    expect(parseProfileWebp(lossy)).toMatchObject({ width: 256, height: 256 });
    expect(parseProfileWebp(lossless)).toMatchObject({ width: 64, height: 32 });
  });
  it("accepts a VP8X header with no flags when the canvas matches the picture", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!;
    expect(parseProfileWebp(riff(vp8x(0, 256, 256), chunk("VP8 ", image.data)))).toMatchObject({ width: 256 });
    expect(parseProfileWebp(riff(vp8x(0, 200, 256), chunk("VP8 ", image.data)))).toBeNull();
  });
  it.each([["ICC", 0x20], ["alpha", 0x10], ["EXIF", 0x08], ["XMP", 0x04], ["animation", 0x02], ["reserved bit", 0x01], ["reserved bit", 0x40]])("rejects a VP8X header that announces %s", (_n, flag) => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!;
    expect(parseProfileWebp(riff(vp8x(flag, 256, 256), chunk("VP8 ", image.data)))).toBeNull();
  });
  it("rejects an EXIF, XMP, ICCP, ALPH or unknown chunk, even after a valid picture", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!;
    for (const kind of ["EXIF", "XMP ", "ICCP", "ALPH", "ANIM", "JUNK"]) {
      expect(parseProfileWebp(riff(chunk("VP8 ", image.data), chunk(kind, Buffer.from("secret!!"))))).toBeNull();
      expect(parseProfileWebp(riff(chunk(kind, Buffer.from("secret!!")), chunk("VP8 ", image.data)))).toBeNull();
    }
  });
  it("rejects two picture chunks and a file with no picture", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!;
    expect(parseProfileWebp(riff(chunk("VP8 ", image.data), chunk("VP8 ", image.data)))).toBeNull();
    expect(parseProfileWebp(riff(vp8x(0, 256, 256)))).toBeNull();
  });
  it("rejects pictures wider or taller than 512 px, however the header is built", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!.data, big = Buffer.from(image);
    big.writeUInt16LE(513, 6);
    expect(parseProfileWebp(riff(chunk("VP8 ", big)))).toBeNull();
    big.writeUInt16LE(256, 6); big.writeUInt16LE(0, 8);
    expect(parseProfileWebp(riff(chunk("VP8 ", big)))).toBeNull();
    const ll = Buffer.from(chunksOf(lossless).find((c) => c.kind === "VP8L")!.data);
    ll[1] = 0xff; ll[2] = (ll[2] & 0xc0) | 0x3f; // width 16384
    expect(parseProfileWebp(riff(chunk("VP8L", ll)))).toBeNull();
  });
  it("rejects a truncated file, a wrong RIFF length and trailing bytes", () => {
    expect(parseProfileWebp(lossy.subarray(0, lossy.length - 2))).toBeNull();
    expect(parseProfileWebp(lossy.subarray(0, 30))).toBeNull();
    const wrong = Buffer.from(lossy); wrong.writeUInt32LE(lossy.length, 4);
    expect(parseProfileWebp(wrong)).toBeNull();
    expect(parseProfileWebp(Buffer.concat([lossy, Buffer.from("<script>alert(1)</script>")]))).toBeNull();
    const padded = Buffer.concat([lossy, Buffer.alloc(2)]); padded.writeUInt32LE(padded.length - 8, 4);
    expect(parseProfileWebp(padded)).toBeNull();
  });
  it("rejects a chunk that claims more bytes than the file holds", () => {
    const lie = Buffer.from(lossy); lie.writeUInt32LE(lossy.length * 2, 16);
    expect(parseProfileWebp(lie)).toBeNull();
  });
  it("rejects a polyglot: a valid WebP behind a script, HTML or ZIP prefix, and one with a script inside a padding byte", () => {
    for (const prefix of ["<script>alert(1)</script>", "<html>", "PK\u0003\u0004", "GIF89a"]) expect(parseProfileWebp(Buffer.concat([Buffer.from(prefix, "latin1"), lossy]))).toBeNull();
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!.data;
    const odd = Buffer.concat([image, Buffer.from([0])]);
    const file = riff(chunk("VP8 ", odd));
    file[file.length - 1] = 0x3c; // a non-zero padding byte
    expect(parseProfileWebp(file)).toBeNull();
  });
  it("rejects other formats and oversize files", async () => {
    expect(parseProfileWebp(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).png().toBuffer())).toBeNull();
    expect(parseProfileWebp(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#fff" } }).jpeg().toBuffer())).toBeNull();
    expect(parseProfileWebp(Buffer.alloc(0))).toBeNull();
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!.data;
    expect(parseProfileWebp(riff(chunk("VP8 ", Buffer.concat([image, Buffer.alloc(photoMaxBytes)]))))).toBeNull();
  });
});

describe("stripWebpMetadata (what the browser step does to Chrome's output)", () => {
  const chromeLike = (image: Buffer) => riff(vp8x(0x20, 256, 256), chunk("ICCP", Buffer.alloc(456, 7)), chunk("VP8 ", image));
  it("turns a Chrome-style VP8X + ICCP + VP8 file into one the server accepts", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!.data, wrapped = chromeLike(image);
    expect(parseProfileWebp(wrapped)).toBeNull();
    const plain = stripWebpMetadata(wrapped)!;
    expect(parseProfileWebp(plain)).toMatchObject({ width: 256, height: 256 });
    expect(chunksOf(Buffer.from(plain)).map((c) => c.kind)).toEqual(["VP8 "]);
  });
  it("keeps an already plain file, odd-sized pictures and lossless pictures", () => {
    expect(parseProfileWebp(stripWebpMetadata(lossy)!)).toMatchObject({ width: 256 });
    expect(parseProfileWebp(stripWebpMetadata(lossless)!)).toMatchObject({ width: 64, height: 32 });
  });
  it("refuses alpha, animation, no picture, two pictures and non-WebP", () => {
    const image = chunksOf(lossy).find((c) => c.kind === "VP8 ")!.data;
    expect(stripWebpMetadata(riff(vp8x(0x10, 256, 256), chunk("VP8 ", image)))).toBeNull();
    expect(stripWebpMetadata(riff(vp8x(0x02, 256, 256), chunk("VP8 ", image)))).toBeNull();
    expect(stripWebpMetadata(riff(chunk("ALPH", Buffer.alloc(8)), chunk("VP8 ", image)))).toBeNull();
    expect(stripWebpMetadata(riff(vp8x(0x20, 256, 256), chunk("ICCP", Buffer.alloc(8))))).toBeNull();
    expect(stripWebpMetadata(riff(chunk("VP8 ", image), chunk("VP8 ", image)))).toBeNull();
    expect(stripWebpMetadata(Buffer.from("not a webp at all, just text"))).toBeNull();
  });
});
