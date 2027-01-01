import { afterEach, expect, it, vi } from "vitest";
import { uploadCommunityFile } from "../../src/components/forum/upload";

afterEach(() => vi.unstubAllGlobals());

it("never sends a picture as it is, even when it was not recognised at first", async () => {
  const asked = vi.fn(); vi.stubGlobal("fetch", asked);
  const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 8, 0x47, 0x50, 0x53, 0, 0, 0, 0xff, 0xd9])], "place.jpg", { type: "image/jpeg" });
  // The first look at the file fails (a file still in the cloud); the next one succeeds.
  const slice = photo.slice.bind(photo); let looks = 0;
  vi.spyOn(photo, "slice").mockImplementation((from, to) => (looks++ ? slice(from, to) : { arrayBuffer: () => Promise.reject(new Error("NotReadableError")) } as unknown as Blob));
  expect(await uploadCommunityFile("synthetic", photo, "attachment")).toMatchObject({ ok: false, problem: "type" });
  expect(asked).not.toHaveBeenCalled();
});

it("says a HEIC photo chosen as a file is HEIC, not that the type is wrong", async () => {
  const asked = vi.fn(); vi.stubGlobal("fetch", asked);
  const head = new Uint8Array(24); head.set([0, 0, 0, 24]); head.set(new TextEncoder().encode("ftypheic"), 4);
  expect(await uploadCommunityFile("synthetic", new File([head], "IMG_1.HEIC", { type: "image/heic" }), "attachment")).toMatchObject({ ok: false, problem: "heic" });
  expect(asked).not.toHaveBeenCalled();
});
