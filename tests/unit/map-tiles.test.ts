import { readFileSync } from "node:fs";
import { PMTiles, Protocol } from "pmtiles";
import { describe, expect, it, vi } from "vitest";
import { maxTileRange, serveMapTiles, type MapTileBucket } from "../../src/worker/map-tiles";

vi.mock("server-only", () => ({}));
const { createAppWorker } = await import("../../src/worker/app");

const file = new Uint8Array(100).map((_, index) => index);
const name = "streets-2026-12.pmtiles", address = `https://app.example.test/map/tiles/${name}`;
const stream = (bytes: Uint8Array) => new Response(new Uint8Array(bytes)).body!;
function bucket(etag = '"one"') {
  const get = vi.fn<MapTileBucket["get"]>(async (key, { range }) => {
    if (key !== name) return null;
    if (range.offset >= file.length) throw new Error("range not satisfiable");
    return { size: file.length, httpEtag: etag, body: stream(file.subarray(range.offset, range.offset + range.length)) };
  });
  return { get, head: vi.fn<MapTileBucket["head"]>(async (key) => (key === name ? { size: file.length, httpEtag: etag } : null)) };
}
function memoryCache() {
  const kept = new Map<string, { body: ArrayBuffer; headers: Headers }>();
  return { kept, match: async (request: Request) => { const hit = kept.get(request.url); return hit && new Response(hit.body, { headers: hit.headers }); },
    put: async (request: Request, response: Response) => { kept.set(request.url, { headers: response.headers, body: await response.arrayBuffer() }); } };
}
const work: Promise<unknown>[] = [];
const ctx = { waitUntil: (promise: Promise<unknown>) => { work.push(promise); } };
const ask = (headers: Record<string, string> = {}, url = address, method = "GET", store = bucket(), cache = memoryCache()) =>
  serveMapTiles(new Request(url, { method, headers }), store, ctx, cache);

describe("the street map's tile address", () => {
  it("answers one range with 206, and keeps it for the next reader", async () => {
    const store = bucket(), cache = memoryCache();
    for (let visit = 0; visit < 2; visit++) {
      const response = await ask({ range: "bytes=10-19" }, address, "GET", store, cache);
      expect(response.status).toBe(206);
      expect(Object.fromEntries(response.headers)).toMatchObject({ "content-range": "bytes 10-19/100", "content-length": "10", "accept-ranges": "bytes",
        etag: '"one"', "cache-control": "public, max-age=31536000, immutable" });
      expect(response.headers.has("set-cookie")).toBe(false);
      expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
      await Promise.all(work);
    }
    expect(store.get).toHaveBeenCalledTimes(1);
    expect([...cache.kept.keys()]).toEqual([`${address}?range=10-19`]);
  });
  it("cuts a range at the end of the file, and refuses one that starts past it", async () => {
    expect((await ask({ range: "bytes=90-200" })).headers.get("content-range")).toBe("bytes 90-99/100");
    const past = await ask({ range: "bytes=100-110" });
    expect([past.status, past.headers.get("content-range")]).toEqual([416, "bytes */100"]);
  });
  it("never gives the whole file or a very large piece", async () => {
    expect((await ask()).status).toBe(400);
    expect((await ask({ range: `bytes=0-${maxTileRange}` })).status).toBe(400);
    for (const range of ["bytes=0-", "bytes=-5", "bytes=9-1", "bytes=0-1,3-4", "items=0-1"]) expect((await ask({ range })).status, range).toBe(416);
  });
  it("never mixes two versions of a file", async () => {
    for (const header of ["if-match", "if-range"]) {
      expect((await ask({ range: "bytes=0-9", [header]: '"one"' })).status).toBe(206);
      expect((await ask({ range: "bytes=0-9", [header]: '"old"' })).status).toBe(412);
    }
  });
  it("answers HEAD, and nothing but its own file names", async () => {
    const head = await ask({}, address, "HEAD");
    expect([head.status, head.headers.get("content-length"), head.body]).toEqual([200, "100", null]);
    for (const other of ["streets.pmtiles", "streets-2026-12.pmtiles/x", "..%2Fsecret", "streets-2025-01.pmtiles"]) {
      expect((await ask({ range: "bytes=0-9" }, `https://app.example.test/map/tiles/${other}`)).status, other).toBe(404);
    }
    expect((await ask({}, address, "POST")).status).toBe(405);
    expect((await serveMapTiles(new Request(address, { headers: { range: "bytes=0-9" } }), undefined, ctx)).status).toBe(404);
  });
  it("is answered by the Worker before any settings, sign-in or database work", async () => {
    const pages = { fetch: vi.fn(async () => new Response("page")) };
    // No other binding or secret: every other address answers 503 here.
    const response = await createAppWorker(pages).fetch(new Request(address, { headers: { range: "bytes=0-9" } }), { MAP_TILES: bucket() } as never, ctx);
    expect(response.status).toBe(206);
    expect(pages.fetch).not.toHaveBeenCalled();
  });
  it("lets the map stretch closer than the file's highest zoom instead of asking for tiles it does not have", async () => {
    const extract = new Uint8Array(readFileSync("tests/fixtures/map/city.pmtiles"));
    extract[101] = 10; // the header's highest zoom, as in the file staging uses
    const protocol = new Protocol();
    protocol.add(new PMTiles({ getKey: () => "city", getBytes: async (offset, length) => ({ data: extract.slice(offset, offset + length).buffer }) }));
    const answer = await protocol.tilev4({ type: "json", url: "pmtiles://city" }, new AbortController());
    expect(answer.data).toMatchObject({ maxzoom: 10 });
  });
});
