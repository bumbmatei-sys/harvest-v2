import { message } from "../i18n/messages";

/**
 * The most a request body may weigh, checked once at the front door (src/proxy.ts and the Worker entry, src/worker/app.ts) while it arrives.
 * A route's own, smaller limit and its input checks still apply after it.
 *
 * A new route gets `defaultBodyCap` without doing anything. Give it a line in `routeCaps` only when something our own screens can send is larger,
 * and in `ownReaders` when it reads and checks the body itself (files, and callbacks from providers): its cap there is a little above its own limit.
 * tests/unit/request-caps.test.ts checks both.
 */
const KB = 1024, MB = 1024 * KB;
export const defaultBodyCap = MB;
const workspace = "^/api/workspaces/[^/]+";

export const routeCaps: ReadonlyArray<readonly [RegExp, number]> = [
  [new RegExp(`${workspace}/crm/imports$`), 14 * MB],
  [new RegExp(`${workspace}/newsletter/automations(/[^/]+)?$`), 5 * MB],
  [new RegExp(`${workspace}/catalog(/[^/]+)?$`), 4 * MB],
  [new RegExp(`${workspace}/docs(/[^/]+)?/import$`), 4 * MB],
  [new RegExp(`${workspace}/office$`), 4_000_000],
  [new RegExp(`${workspace}/linked-drafts$`), 2 * MB],
];

export const ownReaders: ReadonlyArray<readonly [RegExp, number]> = [
  [/^\/api\/account\/photo$/, 512 * KB],
  [/^\/api\/help\/reports\/[^/]+\/pictures$/, MB],
  [/^\/api\/trips\/[^/]+\/[^/]+\/photos$/, 2 * MB],
  [new RegExp(`${workspace}/giving/statements$`), 6 * MB],
  [/^\/api\/files\/scan-answer$/, 64 * KB],
  [/^\/api\/integrations\/(social\/|ads\/)?webhook\/[^/]+$/, 128 * KB],
  [/^\/api\/payments\/stripe\/connect-webhook$/, 128 * KB],
  [/^\/api\/newsletter\/callback$/, 64 * KB],
  [/^\/api\/communities\/email-feedback$/, 64 * KB],
];
/**
 * File bytes on their way to storage (FILE_TRANSFER_PATH): streamed, and checked against the signed size. Exactly this address and no other,
 * as the Worker's buffered API matches it (src/worker/buffered-api.ts).
 */
const transferPath = "/api/files/transfer";

/** Null only for the file transfer. */
export function bodyCap(path: string): number | null {
  if (path === transferPath) return null;
  const at = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return (ownReaders.find(([pattern]) => pattern.test(at)) ?? routeCaps.find(([pattern]) => pattern.test(at)))?.[1] ?? defaultBodyCap;
}

/** Whether `capRequestBody` has anything to read: a write with a body, other than a file transfer. */
export const hasCappedBody = (request: Request) => Boolean(request.body) && !["GET", "HEAD", "OPTIONS"].includes(request.method) && bodyCap(new URL(request.url).pathname) !== null;

/** The same request with its body read in, or a 413 the moment more than the cap has arrived, whatever Content-Length claims. */
export async function capRequestBody(request: Request): Promise<Request | Response> {
  if (!hasCappedBody(request)) return request;
  const cap = bodyCap(new URL(request.url).pathname)!;
  const reader = request.body!.getReader();
  // One buffer that grows up to the cap; each piece is copied into it and let go.
  let buffer = new Uint8Array(Math.min(64 * KB, cap)), size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const end = size + value.byteLength;
    if (end > cap) {
      // Not awaited: a copy of a stream only finishes cancelling when the other copy does.
      void reader.cancel().catch(() => {});
      return Response.json({ error: message("Errors.tooLargeToSave") }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
    }
    if (end > buffer.byteLength) {
      const larger = new Uint8Array(Math.min(cap, Math.max(buffer.byteLength * 2, end)));
      larger.set(buffer.subarray(0, size));
      buffer = larger;
    }
    buffer.set(value, size);
    size = end;
  }
  return new Request(request, { body: buffer.subarray(0, size) });
}
