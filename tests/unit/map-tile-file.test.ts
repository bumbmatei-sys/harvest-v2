import { afterEach, expect, it, vi } from "vitest";
import { TileFile } from "../../src/lib/map-tile-file";

afterEach(() => vi.unstubAllGlobals());

it("cancels the request when the tile file answers with an error, so nothing stays open", async () => {
  let signal: AbortSignal | undefined;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => { signal = init.signal!; return new Response("<html>not found</html>", { status: 404 }); }));
  await expect(new TileFile("https://tiles.example.invalid/city.pmtiles").getBytes(0, 16384)).rejects.toThrow("404");
  expect(signal?.aborted).toBe(true);
});
