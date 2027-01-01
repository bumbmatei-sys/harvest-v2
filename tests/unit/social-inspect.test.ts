import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inspectSocialMedia, inspectsSocialMedia } from "../../src/server/files/social-inspect";
import { InvalidStoredFile } from "../../src/server/storage/adapter";

const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const pptx = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** The object as a store hands it over: in several pieces. */
const held = (bytes: Buffer) => async () => new ReadableStream<Uint8Array>({ start(controller) {
  for (let at = 0; at < bytes.length; at += 7) controller.enqueue(new Uint8Array(bytes.subarray(at, at + 7)));
  controller.close();
} });
const inspect = (bytes: Buffer, mime: string, size = bytes.length) => inspectSocialMedia(held(bytes), { key: "k", mime, size });
const canvas = (alpha = false) => sharp({ create: { width: 40, height: 30, channels: alpha ? 4 : 3, background: alpha ? { r: 1, g: 2, b: 3, alpha: 0.5 } : "#123456" } });

describe("a social upload read from its stored bytes", () => {
  it.each([
    ["JPEG", "image/jpeg", () => canvas().jpeg().toBuffer()],
    ["PNG", "image/png", () => canvas().png().toBuffer()],
    ["GIF", "image/gif", () => canvas().gif().toBuffer()],
    ["lossy WebP", "image/webp", () => canvas().webp().toBuffer()],
    ["lossless WebP", "image/webp", () => canvas().webp({ lossless: true }).toBuffer()],
    ["WebP with alpha", "image/webp", () => canvas(true).webp().toBuffer()],
  ])("gives a %s its type, size, checksum and picture size", async (_, mime, make) => {
    const bytes = await make();
    expect(await inspect(bytes, mime)).toEqual({ mime, size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), metadata: { width: 40, height: 30 } });
  });
  it("names what the bytes are when the sender said otherwise", async () => {
    expect((await inspect(await canvas().png().toBuffer(), "image/jpeg")).mime).toBe("image/png");
  });
  it.each([["application/msword", "d0cf11e0a1b11ae1"], ["application/vnd.ms-powerpoint", "d0cf11e0a1b11ae1"], [docx, "504b0304"], [pptx, "504b0304"], ["application/pdf", "255044462d"]])(
    "takes %s by how it starts, and nothing else under that name", async (mime, start) => {
      const bytes = Buffer.concat([Buffer.from(start, "hex"), Buffer.alloc(64, 1)]);
      expect(await inspect(bytes, mime)).toMatchObject({ mime, size: bytes.length, metadata: {} });
      await expect(inspect(Buffer.from("just words, not a document"), mime)).rejects.toThrow(InvalidStoredFile);
    });
  it("refuses bytes that are no picture, and a stored size that is not the promised one", async () => {
    await expect(inspect(Buffer.from("not a picture"), "image/png")).rejects.toThrow(InvalidStoredFile);
    const png = await canvas().png().toBuffer();
    await expect(inspect(png, "image/png", png.length - 1)).rejects.toThrow(InvalidStoredFile);
    await expect(inspect(png, "image/png", png.length + 1)).rejects.toThrow(InvalidStoredFile);
  });
  it("calls a missing object a failure to try again, not a bad file", async () => {
    const missing = inspectSocialMedia(async () => null, { key: "k", mime: "image/png", size: 1 });
    await expect(missing).rejects.toThrow("FILE_UPLOAD_MISSING");
    await expect(missing).rejects.not.toBeInstanceOf(InvalidStoredFile);
  });
  it("leaves videos, archives, subtitles and very large files unchecked, and a small PDF to the storage", () => {
    expect([["video/mp4", 10], ["application/zip", 10], ["text/vtt", 10], ["image/png", 100 * 1024 * 1024 + 1], ["application/pdf", 1024]]
      .map(([mime, size]) => inspectsSocialMedia(mime as string, size as number))).toEqual([false, false, false, false, false]);
    expect([["image/gif", 10], [docx, 10], ["application/pdf", 20 * 1024 * 1024]].map(([mime, size]) => inspectsSocialMedia(mime as string, size as number))).toEqual([true, true, true]);
  });
});
