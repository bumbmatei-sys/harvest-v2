import { z } from "zod";
import { workerSettings } from "./worker-settings";

// HC-DEC5 (policy pack §6, approved 27 Nov 2026): CRM email addresses, phone numbers and social handles are
// sealed by the application before they are saved. Cloudflare secrets hold two versioned key families,
// 64 hex characters each, a separate key purpose from the Connect staging keys (CONTACT_KEK_*):
// - CRM_CONTACT_KEK_V1/V2: key-encryption keys. HKDF derives the wrapping key for each value's random data key
//   (AES-256-GCM envelope, Web Crypto).
// - CRM_LOOKUP_KEY_V1/V2: fingerprint keys, kept apart from the encryption keys (founder search decision, 1 Dec).
//   HKDF derives HMAC-SHA-256 keys for exact-match lookup hashes and for the two partial-search fingerprints
//   (email domain, last four phone digits). Nothing readable is stored. Every hash includes the ministry id,
//   so the same address gives unrelated hashes in two ministries. During rotation every configured version
//   is tried, current first ("dual-key lookup", pack §6 item 6).
//
// Opening an envelope is restricted: only the audited opener (crm-contact-decrypt.ts) imports openIdentifierEnvelope
// (source guard in tests/unit/crm-contact-crypto.test.ts).

export const identifierKinds = ["email", "phone", "social"] as const;
export type IdentifierKind = typeof identifierKinds[number];
const versions = ["v1", "v2"] as const;
export type CrmKeyVersion = typeof versions[number];
export type CrmKeyEnvironment = { CRM_CONTACT_KEK_V1?: string; CRM_CONTACT_KEK_V2?: string; CRM_LOOKUP_KEY_V1?: string; CRM_LOOKUP_KEY_V2?: string };

const kekFormat = /^[a-f0-9]{64}$/i;
const uuid = z.uuid();
const text = new TextEncoder();
const salt = text.encode("harvest-crm-contact");
const base64 = (value: ArrayBuffer | Uint8Array) => Buffer.from(value instanceof Uint8Array ? value : new Uint8Array(value)).toString("base64");
const bytes = (value: string) => Uint8Array.from(Buffer.from(value, "base64"));

export const identifierEnvelopeSchema = z.object({
  version: z.literal(1), purpose: z.literal("crm-identifier"), keyVersion: z.enum(versions),
  binding: z.string().min(1).max(200),
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  ciphertext: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(2000),
  wrapIv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  wrappedKey: z.string().regex(/^[A-Za-z0-9+/]{64}$/),
}).strict();
export type IdentifierEnvelope = z.infer<typeof identifierEnvelopeSchema>;
export const lookupHashFormat = /^v[12]:[a-f0-9]{64}$/;

/** The one normalization used for storage, duplicate checks and lookups. */
export function normalizeIdentifier(kind: IdentifierKind, value: string) {
  const trimmed = value.trim();
  if (kind === "email") return trimmed.toLowerCase();
  if (kind === "social") return trimmed.replace(/^@+/, "").toLowerCase();
  // E.164 as the CRM input stores it: separators removed, no country guessed. Same rule as public.crm_identifier_normalize.
  return trimmed.replace(/[\s().-]/g, "");
}

/**
 * Binds an envelope to its identifier row (a random id the application chooses before sealing) and its kind, so a copied
 * envelope cannot be opened under another row. The ministry is not part of the binding: public sign-up paths seal before the
 * database has resolved the ministry. The audited opener still refuses rows from another ministry.
 */
export function identifierBinding(identifierId: string, kind: IdentifierKind) {
  return `crm-identifier:${uuid.parse(identifierId)}:${z.enum(identifierKinds).parse(kind)}`;
}

type Family = "CRM_CONTACT_KEK" | "CRM_LOOKUP_KEY";
function readFamily(source: CrmKeyEnvironment, family: Family) {
  const v1 = source[`${family}_V1`] || undefined, v2 = source[`${family}_V2`] || undefined;
  if (!v1 && !v2) return null;
  if ((v1 && !kekFormat.test(v1)) || (v2 && !kekFormat.test(v2)) || (v1 && v2 && v1.toLowerCase() === v2.toLowerCase())) {
    throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  }
  return { keys: { v1, v2 } as Record<CrmKeyVersion, string | undefined>, current: (v2 ? "v2" : "v1") as CrmKeyVersion };
}
function environment(env?: CrmKeyEnvironment): CrmKeyEnvironment {
  return env ?? workerSettings.getStore()?.crmContactKeys ?? {
    CRM_CONTACT_KEK_V1: process.env.CRM_CONTACT_KEK_V1, CRM_CONTACT_KEK_V2: process.env.CRM_CONTACT_KEK_V2,
    CRM_LOOKUP_KEY_V1: process.env.CRM_LOOKUP_KEY_V1, CRM_LOOKUP_KEY_V2: process.env.CRM_LOOKUP_KEY_V2,
  };
}
function readKeys(env?: CrmKeyEnvironment) {
  const source = environment(env);
  const sealing = readFamily(source, "CRM_CONTACT_KEK"), lookup = readFamily(source, "CRM_LOOKUP_KEY");
  if (!sealing && !lookup) return null;
  // Both families are configured together; a fingerprint key never repeats an encryption key.
  if (!sealing || !lookup) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  const sealingValues = Object.values(sealing.keys).filter(Boolean).map((value) => value!.toLowerCase());
  if (Object.values(lookup.keys).some((value) => value && sealingValues.includes(value.toLowerCase()))) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  return { sealing, lookup };
}
function requiredKeys(env?: CrmKeyEnvironment) {
  const config = readKeys(env);
  if (!config) throw new Error("CRM_CONTACT_KEY_UNAVAILABLE");
  return config;
}
type KeyConfig = ReturnType<typeof requiredKeys>;
type FamilyConfig = KeyConfig["sealing"];

/** The key version new envelopes use, or undefined when no key is configured. */
export const crmContactKeyVersion = (env?: CrmKeyEnvironment) => readKeys(env)?.sealing.current;
/** True when this process can seal and look up CRM contact details. */
export const crmContactKeysAvailable = (env?: CrmKeyEnvironment) => readKeys(env) !== null;

async function baseKey(config: FamilyConfig, version: CrmKeyVersion) {
  const secret = config.keys[version];
  if (!secret) throw new Error("CRM_CONTACT_KEY_UNAVAILABLE");
  return crypto.subtle.importKey("raw", Uint8Array.from(Buffer.from(secret, "hex")), "HKDF", false, ["deriveKey"]);
}
const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt, info: text.encode(info) });
async function wrappingKey(config: KeyConfig, version: CrmKeyVersion) {
  return crypto.subtle.deriveKey(hkdf(`crm-identifier-wrap:${version}`), await baseKey(config.sealing, version),
    { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
async function baseBits(config: FamilyConfig, version: CrmKeyVersion) {
  const secret = config.keys[version];
  if (!secret) throw new Error("CRM_CONTACT_KEY_UNAVAILABLE");
  return crypto.subtle.importKey("raw", Uint8Array.from(Buffer.from(secret, "hex")), "HKDF", false, ["deriveBits"]);
}
/** The derived HMAC key bytes for one use and version. The root fingerprint key never leaves this module. */
async function lookupKeyBytes(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint) {
  return new Uint8Array(await crypto.subtle.deriveBits(hkdf(`crm-identifier-${use}:${version}`), await baseBits(config.lookup, version), 256));
}
async function lookupKey(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint) {
  return crypto.subtle.importKey("raw", await lookupKeyBytes(config, version, use), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
const dataParameters = (binding: string, iv: Uint8Array<ArrayBuffer>) =>
  ({ name: "AES-GCM", iv, additionalData: text.encode(JSON.stringify(["crm-identifier-data", binding])) });
const wrapParameters = (binding: string, version: CrmKeyVersion, iv: Uint8Array<ArrayBuffer>) =>
  ({ name: "AES-GCM", iv, additionalData: text.encode(JSON.stringify(["crm-identifier-wrap", binding, version])) });

async function wrap(dataKey: CryptoKey, binding: string, config: KeyConfig) {
  const keyVersion = config.sealing.current;
  const wrapIv = crypto.getRandomValues(new Uint8Array(12));
  const wrapped = await crypto.subtle.wrapKey("raw", dataKey, await wrappingKey(config, keyVersion), wrapParameters(binding, keyVersion, wrapIv));
  return { keyVersion, wrapIv: base64(wrapIv), wrappedKey: base64(wrapped) };
}
async function unwrap(envelope: IdentifierEnvelope, config: KeyConfig, extractable: boolean) {
  return crypto.subtle.unwrapKey("raw", bytes(envelope.wrappedKey), await wrappingKey(config, envelope.keyVersion),
    wrapParameters(envelope.binding, envelope.keyVersion, bytes(envelope.wrapIv)), "AES-GCM", extractable, ["decrypt"]);
}

/** Seals one identifier value under the current key version, with a fresh random data key. */
export async function sealIdentifier(value: string, binding: string, env?: CrmKeyEnvironment): Promise<IdentifierEnvelope> {
  if (typeof value !== "string" || !value.length || value.length > 254) throw new Error("CRM_CONTACT_VALUE_INVALID");
  const config = requiredKeys(env);
  const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(dataParameters(binding, iv), dataKey, text.encode(JSON.stringify({ value })));
  return { version: 1, purpose: "crm-identifier", binding, iv: base64(iv), ciphertext: base64(ciphertext), ...await wrap(dataKey, binding, config) };
}

/**
 * Raw opener. Import it only from the audited opener: every release of plaintext must be preceded by its audit row.
 * Fails closed on a wrong binding, a tampered envelope or a missing key.
 */
export async function openIdentifierEnvelope(value: unknown, expectedBinding: string, env?: CrmKeyEnvironment): Promise<string> {
  const envelope = identifierEnvelopeSchema.parse(value);
  if (envelope.binding !== expectedBinding) throw new Error("CRM_CONTACT_ENVELOPE_INVALID");
  const key = await unwrap(envelope, requiredKeys(env), false);
  const opened = await crypto.subtle.decrypt(dataParameters(expectedBinding, bytes(envelope.iv)), key, bytes(envelope.ciphertext));
  const parsed = JSON.parse(new TextDecoder().decode(opened)) as { value?: unknown };
  if (typeof parsed.value !== "string" || !parsed.value) throw new Error("CRM_CONTACT_ENVELOPE_INVALID");
  return parsed.value;
}

/** Rotation: re-wraps the data key under the current version. The value itself is never decrypted. */
export async function rewrapIdentifier(value: unknown, env?: CrmKeyEnvironment): Promise<IdentifierEnvelope> {
  const envelope = identifierEnvelopeSchema.parse(value);
  const config = requiredKeys(env);
  if (envelope.keyVersion === config.sealing.current) return envelope;
  if (Number(envelope.keyVersion[1]) > Number(config.sealing.current[1])) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  return { ...envelope, ...await wrap(await unwrap(envelope, config, true), envelope.binding, config) };
}

/** lookup: exact match on the whole normalized value; domain and last4: the two partial-search fingerprints. */
type Fingerprint = "lookup" | "domain" | "last4";
export const fingerprintFormat = lookupHashFormat;
async function hashUnder(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint, tenantId: string, kind: IdentifierKind, input: string) {
  // Same input as public.crm_identifier_hashes in SQL: "<ministry id>:<kind>:<value>" (the id and kind contain no colon).
  const mac = await crypto.subtle.sign("HMAC", await lookupKey(config, version, use), text.encode(`${uuid.parse(tenantId)}:${kind}:${input}`));
  return `${version}:${Buffer.from(mac).toString("hex")}`;
}
const versionOrder = (config: KeyConfig) => [config.lookup.current, ...versions.filter((version) => version !== config.lookup.current && config.lookup.keys[version])];

/** The part a partial search may match: the email domain, or the last four digits of a phone number. Social handles have none. */
export function searchPart(kind: IdentifierKind, normalized: string) {
  if (kind === "email") { const at = normalized.lastIndexOf("@"); return at > 0 && at < normalized.length - 1 ? normalized.slice(at + 1) : null; }
  if (kind === "phone") { const digits = normalized.replace(/\D/g, ""); return digits.length >= 4 ? digits.slice(-4) : null; }
  return null;
}
const partUse = (kind: IdentifierKind): Fingerprint => kind === "email" ? "domain" : "last4";

/** What a new identifier row stores: the exact-match hash and the partial-search fingerprint (current version). Pass the normalized value. */
export async function identifierHashes(tenantId: string, kind: IdentifierKind, normalized: string, env?: CrmKeyEnvironment) {
  const config = requiredKeys(env), version = config.lookup.current, part = searchPart(kind, normalized);
  return {
    lookupHash: await hashUnder(config, version, "lookup", tenantId, kind, normalized),
    searchHash: part === null ? null : await hashUnder(config, version, partUse(kind), tenantId, kind, part),
  };
}
/** Every exact-match hash an existing identifier may be stored under: the current version first, then any other configured version. */
export async function lookupHashes(tenantId: string, kind: IdentifierKind, normalized: string, env?: CrmKeyEnvironment) {
  const config = requiredKeys(env);
  return Promise.all(versionOrder(config).map((version) => hashUnder(config, version, "lookup", tenantId, kind, normalized)));
}
/** Every partial-search fingerprint for an email domain ("example.org") or the last four phone digits, all configured versions. */
export async function searchHashes(tenantId: string, kind: "email" | "phone", part: string, env?: CrmKeyEnvironment) {
  const config = requiredKeys(env);
  const input = kind === "email" ? part.trim().replace(/^@/, "").toLowerCase() : part.replace(/\D/g, "");
  if (kind === "phone" && input.length !== 4) throw new Error("CRM_CONTACT_SEARCH_INVALID");
  if (kind === "email" && !/^[^@\s]+\.[^@\s]+$/.test(input)) throw new Error("CRM_CONTACT_SEARCH_INVALID");
  return Promise.all(versionOrder(config).map((version) => hashUnder(config, version, partUse(kind), tenantId, kind, input)));
}

/**
 * The derived fingerprint keys (never the root key or an encryption key) for the database's own lookups, as the
 * transaction-local setting app.crm_lookup_keys (same pattern as the newsletter suppression keys). Current version first.
 */
export async function sqlLookupKeys(env?: CrmKeyEnvironment) {
  const config = requiredKeys(env);
  const uses: Fingerprint[] = ["lookup", "domain", "last4"];
  const entries = await Promise.all(uses.map(async (use) => [use, await Promise.all(versionOrder(config).map(async (version) =>
    [version, Buffer.from(await lookupKeyBytes(config, version, use)).toString("hex")]))] as const));
  return JSON.stringify(Object.fromEntries(entries));
}
