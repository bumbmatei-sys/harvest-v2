import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeImageFilename, normalizeImageMime, sniffImageMime } from "@/lib/files";

const mocks = vi.hoisted(() => ({
  withoutHiddenData: vi.fn<(file: File, edge?: number) => Promise<File>>(),
  putFile: vi.fn(),
}));

vi.mock("@/lib/public-picture", async () => {
  const actual = await vi.importActual<typeof import("@/lib/public-picture")>("@/lib/public-picture");
  return { ...actual, withoutHiddenData: mocks.withoutHiddenData };
});
vi.mock("@/lib/put-file", () => ({
  putFile: mocks.putFile,
  PutError: class PutError extends Error {
    code: string;
    constructor(code: string) { super(code); this.code = code; }
  },
}));

import { confirmNewsletterImage, uploadNewsletterImage } from "@/lib/email/image-upload";
import { PublicPictureError } from "@/lib/public-picture";

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00]);

const jsonResponse = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const hooks = () => ({ onPhase: vi.fn(), onProgress: vi.fn() });

afterEach(() => {
  vi.unstubAllGlobals();
  mocks.withoutHiddenData.mockReset();
  mocks.putFile.mockReset();
});

describe("image MIME and filename normalization", () => {
  it("normalizes common browser and phone MIME aliases", () => {
    expect(normalizeImageMime("image/jpg")).toBe("image/jpeg");
    expect(normalizeImageMime("IMAGE/PJPEG; charset=binary")).toBe("image/jpeg");
    expect(normalizeImageMime("image/x-png")).toBe("image/png");
    expect(normalizeImageMime("image/x-webp")).toBe("image/webp");
    expect(normalizeImageMime("image/gif")).toBe("image/gif");
  });

  it("sniffs JPEG, PNG, and WebP from leading magic bytes only", () => {
    expect(sniffImageMime(jpegBytes)).toBe("image/jpeg");
    expect(sniffImageMime(pngBytes)).toBe("image/png");
    expect(sniffImageMime(webpBytes)).toBe("image/webp");
    expect(sniffImageMime(gifBytes)).toBeNull();
    expect(sniffImageMime(new Uint8Array([0x01, 0x02]))).toBeNull();
  });

  it("normalizes extensionless, mismatched, and path-like Android gallery filenames safely", () => {
    expect(normalizeImageFilename("1000012345", "image/jpeg")).toBe("1000012345.jpg");
    expect(normalizeImageFilename("IMG_1234.heic", "image/jpeg")).toBe("IMG_1234.jpg");
    expect(normalizeImageFilename("../evil/photo.bin", "image/png")).toBe("photo.png");
    expect(normalizeImageFilename("cover.JPEG", "image/jpeg")).toBe("cover.JPEG");
    expect(normalizeImageFilename("   ", "image/webp")).toBe("image.webp");
  });
});

describe("uploadNewsletterImage", () => {
  it("accepts image/jpg alias and normalizes the request payload to image/jpeg", async () => {
    const file = new File([jpegBytes], "photo.JPG", { type: "image/jpg" });
    mocks.withoutHiddenData.mockImplementation(async (f) => f);
    mocks.putFile.mockResolvedValue(undefined);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { file: { id: "f1", status: "pending" }, upload: { url: "https://s.test/u", method: "PUT", headers: {} } }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "f1", status: "ready" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadNewsletterImage("t1", file, hooks());

    expect(result).toEqual({ ok: true, state: "ready", fileId: "f1" });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.mime).toBe("image/jpeg");
    expect(sent.name).toBe("photo.JPG");
  });

  it("infers MIME from magic bytes when type is empty or application/octet-stream and fixes extensionless filenames", async () => {
    for (const [mime, bytes, rawName, expectedMime, expectedName] of [
      ["", pngBytes, "1000012345", "image/png", "1000012345.png"],
      ["application/octet-stream", webpBytes, "gallery.bin", "image/webp", "gallery.webp"],
    ] as const) {
      const file = new File([bytes], rawName, { type: mime });
      mocks.withoutHiddenData.mockImplementation(async (f) => f);
      mocks.putFile.mockResolvedValue(undefined);
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(jsonResponse(200, { file: { id: "f2", status: "pending" }, upload: { url: "https://s.test/u", method: "PUT", headers: {} } }))
        .mockResolvedValueOnce(jsonResponse(200, { id: "f2", status: "ready" }));
      vi.stubGlobal("fetch", fetchMock);

      const result = await uploadNewsletterImage("t1", file, hooks());

      expect(result).toEqual({ ok: true, state: "ready", fileId: "f2" });
      const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
      expect(sent.mime).toBe(expectedMime);
      expect(sent.name).toBe(expectedName);
    }
  });

  it("still rejects non-image bytes even when MIME is empty or application/octet-stream", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const bad = new File([gifBytes], "fake.jpg", { type: "application/octet-stream" });

    expect(await uploadNewsletterImage("t1", bad, hooks())).toEqual({ ok: false, problem: "type" });
    expect(mocks.withoutHiddenData).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes oversized images (over the longest side) to withoutHiddenData for downscaling instead of rejecting early", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 6000, height: 4000, close }));
    const file = new File([jpegBytes], "huge.jpg", { type: "image/jpeg" });
    mocks.withoutHiddenData.mockResolvedValue(new File([jpegBytes], "huge.jpg", { type: "image/jpeg" }));
    mocks.putFile.mockResolvedValue(undefined);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { file: { id: "f3", status: "pending" }, upload: { url: "https://s.test/u", method: "PUT", headers: {} } }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "f3", status: "ready" }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadNewsletterImage("t1", file, hooks());

    expect(result).toEqual({ ok: true, state: "ready", fileId: "f3" });
    expect(mocks.withoutHiddenData).toHaveBeenCalledWith(expect.any(File), 1600, { maxBytes: 5 * 1024 * 1024, maxPixels: Infinity });
  });

  it("takes a photo over the server's 5 MB, asks for it to be shrunk to it, and refuses only a far too large one", async () => {
    const large = new File([jpegBytes, new Uint8Array(12 * 1024 * 1024)], "large.jpg", { type: "image/jpeg" });
    mocks.withoutHiddenData.mockResolvedValue(new File([jpegBytes], "large.jpg", { type: "image/jpeg" }));
    mocks.putFile.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(jsonResponse(200, { file: { id: "f4", status: "pending" }, upload: { url: "https://s.test/u", method: "PUT", headers: {} } }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "f4", status: "ready" })));
    expect(await uploadNewsletterImage("t1", large, hooks())).toEqual({ ok: true, state: "ready", fileId: "f4" });
    expect(mocks.withoutHiddenData).toHaveBeenCalledWith(expect.any(File), 1600, { maxBytes: 5 * 1024 * 1024, maxPixels: 64_000_000 });
    const huge = new File([jpegBytes, new Uint8Array(40 * 1024 * 1024)], "huge.jpg", { type: "image/jpeg" });
    expect(await uploadNewsletterImage("t1", huge, hooks())).toEqual({ ok: false, problem: "sourceTooLarge" });
    expect(await uploadNewsletterImage("t1", new File(["\0\0\0\x18ftypheic"], "a.heic", { type: "image/heic" }), hooks())).toEqual({ ok: false, problem: "heic" });
  });

  it("maps PublicPictureError codes to localized problem keys without leaking raw exception text", async () => {
    const file = new File([jpegBytes], "broken.jpg", { type: "image/jpeg" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const [code, problem] of [
      ["DECODE", "decode"],
      ["CANVAS", "canvas"],
      ["ENCODE", "encode"],
      ["UNSUPPORTED_OUTPUT", "unsupported_output"],
    ] as const) {
      mocks.withoutHiddenData.mockRejectedValueOnce(new PublicPictureError(code));
      expect(await uploadNewsletterImage("t1", file, hooks())).toEqual({ ok: false, problem });
    }

    mocks.withoutHiddenData.mockRejectedValueOnce(new Error("DOMException: internal decoder state"));
    expect(await uploadNewsletterImage("t1", file, hooks())).toEqual({ ok: false, problem: "rejected" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns rejected when reading the file header throws", async () => {
    const unreadable = new File([jpegBytes], "broken.jpg", { type: "image/jpeg" });
    vi.spyOn(unreadable, "slice").mockReturnValue({
      arrayBuffer: () => Promise.reject(new Error("NotReadableError")),
    } as unknown as Blob);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(await uploadNewsletterImage("t1", unreadable, hooks())).toEqual({ ok: false, problem: "rejected" });
    expect(mocks.withoutHiddenData).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces server error response bodies on create and confirm while keeping return-shape compatibility", async () => {
    const file = new File([pngBytes], "a.png", { type: "image/png" });
    mocks.withoutHiddenData.mockImplementation(async (f) => f);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse(400, { error: "Filename must match the image type." })));
    expect(await uploadNewsletterImage("t1", file, hooks())).toEqual({
      ok: false,
      problem: "rejected",
      message: "Filename must match the image type.",
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse(429, { error: "Daily upload limit reached." })));
    expect(await uploadNewsletterImage("t1", file, hooks())).toEqual({
      ok: false,
      problem: "failed",
      message: "Daily upload limit reached.",
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse(400, {})));
    expect(await uploadNewsletterImage("t1", file, hooks())).toEqual({ ok: false, problem: "rejected" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse(409, { error: "Upload is unavailable. Retry confirmation." })));
    expect(await confirmNewsletterImage("t1", "f9")).toEqual({
      ok: false,
      problem: "failed",
      fileId: "f9",
      message: "Upload is unavailable. Retry confirmation.",
    });
  });
});
