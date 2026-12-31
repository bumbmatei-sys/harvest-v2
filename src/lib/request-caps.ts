import { message } from "../i18n/messages";

/**
 * The most a request body may weigh, checked once at the front door (src/proxy.ts and the Worker entry, src/worker/app.ts) while it arrives, so no
 * route ever holds more than this. A route's own, smaller limit and its input checks still apply after it.
 *
 * A new route gets `defaultBodyCap` without doing anything. Give it a line in `routeCaps` only when something our own screens can send is larger,
 * and in `ownReaders` only when it reads and limits the body itself (files, and callbacks from providers). tests/unit/request-caps.test.ts checks both.
 */
const MB = 1024 * 1024;
export const defaultBodyCap = MB;
const workspace = "^/api/workspaces/[^/]+";

export const routeCaps: ReadonlyArray<readonly [RegExp, number]> = [
  [new RegExp(`${workspace}/crm/imports$`), 12 * MB],
  [new RegExp(`${workspace}/newsletter/automations(/[^/]+)?$`), 5 * MB],
  [new RegExp(`${workspace}/catalog(/[^/]+)?$`), 4 * MB],
  [new RegExp(`${workspace}/docs(/[^/]+)?/import$`), 4 * MB],
  [new RegExp(`${workspace}/office$`), 4_000_000],
  [new RegExp(`${workspace}/linked-drafts$`), 2 * MB],
];

export const ownReaders: readonly RegExp[] = [
  /^\/api\/account\/photo$/,
  /^\/api\/help\/reports\/[^/]+\/pictures$/,
  /^\/api\/trips\/[^/]+\/[^/]+\/photos$/,
  new RegExp(`${workspace}/giving/statements$`),
  /^\/api\/files\/scan-answer$/,
  /^\/api\/integrations\/(social\/|ads\/)?webhook\/[^/]+$/,
  /^\/api\/payments\/stripe\/connect-webhook$/,
  /^\/api\/newsletter\/callback$/,
  /^\/api\/communities\/email-feedback$/,
];
/** File bytes on their way to storage (FILE_TRANSFER_PATH): no route file, checked against the signed size. */
const transferPath = "/api/files/transfer";

/** Null where the route reads the body itself. */
export function bodyCap(path: string): number | null {
  const at = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (at === transferPath || ownReaders.some((pattern) => pattern.test(at))) return null;
  return routeCaps.find(([pattern]) => pattern.test(at))?.[1] ?? defaultBodyCap;
}

/** Whether `capRequestBody` has anything to read: a write with a body, to a route without a reader of its own. */
export const hasCappedBody = (request: Request) => Boolean(request.body) && !["GET", "HEAD", "OPTIONS"].includes(request.method) && bodyCap(new URL(request.url).pathname) !== null;

/** The same request with its body read in, or a 413 the moment more than the cap has arrived, whatever Content-Length claims. */
export async function capRequestBody(request: Request): Promise<Request | Response> {
  if (!hasCappedBody(request)) return request;
  const cap = bodyCap(new URL(request.url).pathname)!;
  const reader = request.body!.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) {
      // Not awaited: a copy of a stream only finishes cancelling when the other copy does.
      void reader.cancel().catch(() => {});
      return Response.json({ error: message("Errors.tooLargeToSave") }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { body.set(chunk, at); at += chunk.byteLength; }
  return new Request(request, { body });
}
