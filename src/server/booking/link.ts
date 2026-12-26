import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

const mac = (key: Buffer, purpose: string, value: string) => createHmac("sha256", key).update(`booking:${purpose}:${value}`).digest("base64url");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A signed value: `<id>.<number>.<signature>`. The purpose keeps a hold, a link and a proof apart. */
export const signBooking = (key: Buffer, purpose: "hold" | "manage" | "proof", id: string, n: number) => `${id}.${n}.${mac(key, purpose, `${id}.${n}`)}`;
export function readBooking(key: Buffer, purpose: "hold" | "manage" | "proof", token: string) {
  const [id, n, signature, extra] = token.split(".");
  if (!id || !/^\d{1,13}$/.test(n ?? "") || extra !== undefined || !same(signature ?? "", mac(key, purpose, `${id}.${n}`))) return null;
  return { id, n: Number(n) };
}
/** The fingerprint of an address, for the limit and for matching the confirmation to the hold. */
export const addressHash = (key: Buffer, email: string) => mac(key, "address", email.trim().toLowerCase());
export const managePath = (key: Buffer, id: string, version: number) => `/booking/${signBooking(key, "manage", id, version)}`;
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const codeHash = (key: Buffer, id: string, address: string, code: string) => mac(key, "code", `${id}:${address}:${code}`);
