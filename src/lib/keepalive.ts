/**
 * Room for keepalive request bodies. Browsers allow 64 KiB of keepalive bodies in flight per page, shared by every keepalive request, and
 * refuse a request past it ("Failed to fetch"); this page-wide budget keeps half of that for headroom and for other keepalive senders.
 */
export const keepaliveBudget = 32 * 1024;
let reserved = 0;

/** A request body's size in bytes as sent (UTF-8), not in string length: Romanian, CJK and emoji text take more than one byte a character. */
export const utf8Bytes = (body: string) => new TextEncoder().encode(body).length;

/** Whether a body would fit in the keepalive budget right now. */
export const keepaliveFits = (body: string) => reserved + utf8Bytes(body) <= keepaliveBudget;

/** Reserves room for one keepalive body until the returned release runs; null when it does not fit (send it as a normal request). */
export function reserveKeepalive(body: string): (() => void) | null {
  const bytes = utf8Bytes(body);
  if (reserved + bytes > keepaliveBudget) return null;
  reserved += bytes;
  let released = false;
  return () => { if (!released) { released = true; reserved -= bytes; } };
}
