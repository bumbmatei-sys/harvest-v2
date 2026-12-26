// The only module that seals and opens what a booking keeps of a person without an account. Its key is derived from the booking key alone.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

/** An address or a number kept with a booking: AES-GCM under a key derived from the booking key. */
const sealingKey = (key: Buffer) => createHmac("sha256", key).update("booking:sealing").digest();
export function seal(key: Buffer, value: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", sealingKey(key), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}
export function unseal(key: Buffer, value: string | null) {
  if (!value) return null;
  const raw = Buffer.from(value, "base64url"), decipher = createDecipheriv("aes-256-gcm", sealingKey(key), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
