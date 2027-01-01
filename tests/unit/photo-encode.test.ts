import { expect, it } from "vitest";
import { encodeProfilePhoto, photoFailure, PhotoEncodeError, type PhotoCanvas, type PhotoDeps } from "../../src/lib/photo-encode";

const deps = (type: string | null, size = 1000, decoded = { width: 800, height: 400, source: {} }): { deps: PhotoDeps; draws: number[][] } => {
  const draws: number[][] = [];
  const canvas: PhotoCanvas = { width: 256, height: 256,
    getContext: () => ({ fillStyle: "", fillRect() {}, drawImage: (_i, ...a) => { draws.push(a); } }),
    toBlob: (done) => done(type === null ? null : new Blob([new Uint8Array(size)], { type })) };
  return { deps: { clean: (bytes) => bytes, background: () => "Canvas", decode: async () => decoded, canvas: () => canvas }, draws };
};
const reason = async (p: Promise<unknown>) => (await p.then(() => null, (e) => e) as PhotoEncodeError | null)?.reason;

it("crops a centred square and returns the WebP", async () => {
  const { deps: d, draws } = deps("image/webp");
  const blob = await encodeProfilePhoto(new Blob(["x"]), d);
  expect(blob.type).toBe("image/webp");
  expect(draws[0]).toEqual([200, 0, 400, 400, 0, 0, 256, 256]);
});
it("writes a JPEG where the browser cannot write WebP, as an iPhone's cannot", async () => {
  const { deps: d } = deps("image/jpeg");
  const asked: string[] = [], canvas = d.canvas();
  const iphone: PhotoDeps = { ...d, canvas: () => ({ ...canvas, toBlob: (done, type) => { asked.push(type); done(new Blob([new Uint8Array(1000)], { type: type === "image/webp" ? "image/png" : "image/jpeg" })); } }) };
  expect((await encodeProfilePhoto(new Blob(["x"]), iphone)).type).toBe("image/jpeg");
  expect(asked).toEqual(["image/webp", "image/jpeg"]);
});
it("says unsupported when the browser answers with another type or nothing", async () => {
  expect(await reason(encodeProfilePhoto(new Blob(["x"]), deps("image/png").deps))).toBe(photoFailure.unsupported);
  expect(await reason(encodeProfilePhoto(new Blob(["x"]), deps(null).deps))).toBe(photoFailure.unsupported);
});
it("says unreadable for a file that cannot be decoded and too_large when no quality fits", async () => {
  const broken: PhotoDeps = { background: () => "Canvas", decode: async () => { throw new Error("no"); }, canvas: () => deps("image/webp").deps.canvas() };
  expect(await reason(encodeProfilePhoto(new Blob(["x"]), broken))).toBe(photoFailure.unreadable);
  expect(await reason(encodeProfilePhoto(new Blob(["x"]), deps("image/webp", 300 * 1024).deps))).toBe(photoFailure.tooLarge);
});
