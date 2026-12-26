// The street map's one tile file (docs/plans/street-map-tiles.md), read by byte range from our own storage behind our own address.
// Public data: served before sign-in and before any database work, with no cookie. A range says roughly which area someone is looking at, so
// nothing here logs the request.

/** What this route needs of the R2 binding `MAP_TILES`. */
export type MapTileBucket = {
  head(key: string): Promise<{ size: number; httpEtag: string } | null>;
  get(key: string, options: { range: { offset: number; length: number } }): Promise<{ size: number; httpEtag: string; body: ReadableStream<Uint8Array> } | null>;
};
type TileCache = { match(request: Request): Promise<Response | undefined>; put(request: Request, response: Response): Promise<void> };

export const mapTilePrefix = "/map/tiles/";
/** Versioned names only: a new build of the map is a new file, so an answer can be cached for a year. */
export const mapTileFileName = /^streets-\d{4}-\d{2}\.pmtiles$/;
/** Far above the largest read the map library makes, far below the file. */
export const maxTileRange = 16 * 1024 * 1024;

const refuse = (status: number, headers?: Record<string, string>) => new Response(null, { status, headers: { "cache-control": "private, no-store", ...headers } });
const fileHeaders = (etag: string) => ({
  "content-type": "application/octet-stream", "accept-ranges": "bytes", etag, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff",
});

export async function serveMapTiles(request: Request, bucket: MapTileBucket | undefined, ctx: { waitUntil(promise: Promise<unknown>): void },
  cache: TileCache | undefined = (globalThis as { caches?: { default?: TileCache } }).caches?.default): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return refuse(405, { allow: "GET, HEAD" });
  const url = new URL(request.url), name = url.pathname.slice(mapTilePrefix.length);
  if (!bucket || !mapTileFileName.test(name)) return refuse(404);
  try {
    if (request.method === "HEAD") {
      const file = await bucket.head(name);
      return file ? new Response(null, { status: 200, headers: { ...fileHeaders(file.httpEtag), "content-length": String(file.size) } }) : refuse(404);
    }
    const header = request.headers.get("range");
    if (!header) return refuse(400, { "accept-ranges": "bytes" });
    const parsed = /^bytes=(\d{1,15})-(\d{1,15})$/.exec(header);
    const start = Number(parsed?.[1]), end = Number(parsed?.[2]);
    if (!parsed || end < start) return refuse(416);
    if (end - start + 1 > maxTileRange) return refuse(400, { "accept-ranges": "bytes" });
    // A reader holding pieces of one version must never be given pieces of another.
    const wanted = request.headers.get("if-match") ?? request.headers.get("if-range");
    const answer = (body: ReadableStream<Uint8Array> | null, etag: string, contentRange: string, length: string) => {
      if (wanted && wanted !== etag) return refuse(412);
      return new Response(body, { status: 206, headers: { ...fileHeaders(etag), "content-range": contentRange, "content-length": length } });
    };
    // The Cache API refuses to store a 206, so a range is kept as a plain answer under its own key.
    const key = new Request(`${url.origin}${url.pathname}?range=${start}-${end}`);
    const kept = await cache?.match(key);
    if (kept) return answer(kept.body, kept.headers.get("etag") ?? "", kept.headers.get("x-content-range") ?? "", kept.headers.get("content-length") ?? "");
    let found: Awaited<ReturnType<MapTileBucket["get"]>>;
    try {
      found = await bucket.get(name, { range: { offset: start, length: end - start + 1 } });
    } catch (error) {
      // R2 throws for a range that starts past the end of the file.
      const file = await bucket.head(name);
      if (file && start >= file.size) return refuse(416, { "content-range": `bytes */${file.size}` });
      throw error;
    }
    if (!found) return refuse(404);
    if (start >= found.size) return refuse(416, { "content-range": `bytes */${found.size}` });
    const last = Math.min(end, found.size - 1), contentRange = `bytes ${start}-${last}/${found.size}`, length = String(last - start + 1);
    if (!cache) return answer(found.body, found.httpEtag, contentRange, length);
    const [now, later] = found.body.tee();
    ctx.waitUntil(cache.put(key, new Response(later, { headers: { ...fileHeaders(found.httpEtag), "content-length": length, "x-content-range": contentRange } })).catch(() => {}));
    return answer(now, found.httpEtag, contentRange, length);
  } catch {
    console.error("map_tiles_unavailable");
    return refuse(503);
  }
}
