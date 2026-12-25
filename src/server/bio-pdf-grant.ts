import { createHmac, timingSafeEqual } from "node:crypto";
import { requiredEnv } from "../lib/env";
import { workerSettings } from "./worker-settings";

/** A page's reader opens a public PDF with a grant bound to that page and that file, good for a few minutes. The bare address never gives the file. */
export const bioPdfGrantSeconds = 300;
const key = () => workerSettings.getStore()?.grantSecret ?? requiredEnv("FILE_GRANT_SECRET");
const signature = (handle: string, file: string, expires: number) => createHmac("sha256", key()).update(JSON.stringify(["bio-pdf:v1", handle, file, expires])).digest();

export function bioPdfGrant(handle: string, file: string, now = Math.floor(Date.now() / 1000)) {
  const expires = now + bioPdfGrantSeconds;
  return `${expires}.${signature(handle, file, expires).toString("base64url")}`;
}
export function validBioPdfGrant(handle: string, file: string, grant: string | null, now = Math.floor(Date.now() / 1000)) {
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(grant ?? "");
  if (!match) return false;
  const expires = Number(match[1]);
  if (expires <= now || expires > now + bioPdfGrantSeconds) return false;
  const supplied = Buffer.from(match[2], "base64url");
  return supplied.length === 32 && timingSafeEqual(signature(handle, file, expires), supplied);
}

/**
 * Whether the request is the reader's own script: it sends a header that a visit cannot, and that another site cannot without a permission this
 * site never gives. Where the browser also says where it comes from (older ones don't), it must be this site.
 */
export function fromReader(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("x-harvest-reader") === "1" && (site === null || site === "same-origin");
}
