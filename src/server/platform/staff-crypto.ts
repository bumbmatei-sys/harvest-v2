import { createOTP } from "@better-auth/utils/otp";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { workerSettings } from "../worker-settings";

/**
 * The staff check's own keys: HARVEST_STAFF_CHECK_KEY_V1 (and V2 while rotating), 32 random bytes in hex, never derived from the sign-in secret.
 * The authenticator secret is encrypted and recovery codes are stored as keyed hashes. Without a key nothing is set up or checked.
 */
export type StaffCheckKeys = { HARVEST_STAFF_CHECK_KEY_V1?: string; HARVEST_STAFF_CHECK_KEY_V2?: string };
const text = new TextEncoder();
const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const hex = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("hex");

function keys(source: StaffCheckKeys = workerSettings.getStore()?.staffCheckKeys ?? (process.env as StaffCheckKeys)) {
  const found = ([["v1", source.HARVEST_STAFF_CHECK_KEY_V1], ["v2", source.HARVEST_STAFF_CHECK_KEY_V2]] as const).flatMap(([version, value]) => value ? [{ version, value }] : []);
  if (!found.length || found.some(key => !/^[a-f0-9]{64}$/i.test(key.value))) throw new AccessError(409, message("Errors.workspaceUnavailable"), { code: "STAFF_CHECK_NOT_CONFIGURED" });
  return found.reverse();
}
async function derive(value: string, use: "secret" | "recovery") {
  const base = await crypto.subtle.importKey("raw", Buffer.from(value, "hex"), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: text.encode("harvest-staff-check"), info: text.encode(use) }, base,
    use === "secret" ? { name: "AES-GCM", length: 256 } : { name: "HMAC", hash: "SHA-256", length: 256 }, false, use === "secret" ? ["encrypt", "decrypt"] : ["sign"]);
}

/** `version.iv.ciphertext`, bound to the person, so a row copied to someone else does not open. */
export async function sealSecret(secret: string, user: string) {
  const [key] = keys(), iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: text.encode(user) }, await derive(key.value, "secret"), text.encode(secret));
  return `${key.version}.${Buffer.from(iv).toString("base64url")}.${Buffer.from(sealed).toString("base64url")}`;
}
export async function openSecret(sealed: string, user: string) {
  const [version, iv, data] = sealed.split("."), key = keys().find(k => k.version === version);
  if (!key || !iv || !data) throw new Error("STAFF_CHECK_SECRET_UNREADABLE");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64url"), additionalData: text.encode(user) }, await derive(key.value, "secret"), Buffer.from(data, "base64url")));
}

/** A new authenticator secret: 32 base32 characters (160 bits). Apps read the same characters as the otpauth link carries. */
export const newAuthenticatorSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => base32Alphabet[byte % 32]).join("");
function decodeBase32(value: string) {
  let bits = 0, held = 0;
  const out: number[] = [];
  for (const character of value) {
    held = (held << 5) | base32Alphabet.indexOf(character); bits += 5;
    if (bits >= 8) { bits -= 8; out.push((held >>> bits) & 255); }
  }
  return new Uint8Array(out);
}
export const authenticatorLink = (secret: string, account: string) => createOTP(decodeBase32(secret), { digits: 6, period: 30 }).url("Harvest team", account);
/** The time step the code belongs to (the one before, this one or the next), or null. The database then lets each step pass once. */
export async function matchingStep(secret: string, code: string, now = Date.now()) {
  const otp = createOTP(decodeBase32(secret), { digits: 6, period: 30 }), current = Math.floor(now / 30_000);
  let found: number | null = null;
  for (const step of [current - 1, current, current + 1]) if (await otp.hotp(step) === code) found = step;
  return found;
}

const plain = (code: string) => code.toUpperCase().replace(/[^A-Z2-7]/g, "");
const hashWith = async (value: string, user: string, code: string) => hex(await crypto.subtle.sign("HMAC", await derive(value, "recovery"), text.encode(`${user}:${plain(code)}`)));
/** Ten codes to show once, with the hashes that are stored. */
export async function newRecoveryCodes(user: string) {
  const [key] = keys();
  const codes = Array.from({ length: 10 }, () => newAuthenticatorSecret().slice(0, 10).replace(/^(.{5})/, "$1-"));
  return { codes, hashes: await Promise.all(codes.map(code => hashWith(key.value, user, code))) };
}
/** One hash per configured key, newest first: a code made before a rotation still works. */
export const recoveryHashes = (user: string, code: string) => Promise.all(keys().map(key => hashWith(key.value, user, code)));
