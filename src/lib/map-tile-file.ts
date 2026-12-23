import { FetchSource, type RangeResponse } from "pmtiles";

/**
 * The street map's one tile file. The library gives up on a failed read without taking or cancelling the answer's body, which leaves the request
 * open in the browser for as long as the page lives (a missing file answers with a whole error page). A failed read is cancelled here.
 */
export class TileFile extends FetchSource {
  override async getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    const stop = new AbortController();
    if (signal?.aborted) stop.abort();
    signal?.addEventListener("abort", () => stop.abort(), { once: true });
    try {
      return await super.getBytes(offset, length, stop.signal, etag);
    } catch (error) {
      stop.abort();
      throw error;
    }
  }
}
