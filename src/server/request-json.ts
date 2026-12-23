import { message } from "../i18n/messages";
import { AccessError } from "./permissions";

export async function readBoundedJson(request: Request, maxBytes: number,
  tooLarge: () => Error = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"))): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
    } catch {
      throw new SyntaxError();
    }
  } finally {
    reader.releaseLock();
  }
}

/** The request body as bytes, read in chunks and refused (413) the moment it passes `maxBytes`, whatever Content-Length claims. */
export async function readBoundedBytes(request: Request, maxBytes: number): Promise<Buffer> {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new AccessError(413, message("Errors.checkTheSuppliedDetails"));
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  } finally {
    reader.releaseLock();
  }
}

/**
 * The body of a signed-in person's own write: 64 KB unless the route says otherwise, refused with 413 while it is still arriving, so nobody can make
 * the server hold a huge body before the input check sees it.
 */
export const readPersonalJson = (request: Request, maxBytes = 64 * 1024) =>
  readBoundedJson(request, maxBytes, () => new AccessError(413, message("Errors.checkTheSuppliedDetails")));
