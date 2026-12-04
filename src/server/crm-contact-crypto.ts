import { z } from "zod";
import { crmKeyNames, type CrmKeyEnvironment } from "../lib/crm-key-names";
import { workerSettings } from "./worker-settings";

// HC-DEC5 (policy pack §6, approved 27 Nov 2026): CRM email addresses, phone numbers and social handles are
// sealed by the application before they are saved. Cloudflare secrets hold two versioned key families,
// 64 hex characters each, a separate key purpose from the Connect staging keys (CONTACT_KEK_*):
// - CRM_CONTACT_KEK_V<n>: key-encryption keys. HKDF derives the wrapping key for each value's random data key
//   (AES-256-GCM envelope, Web Crypto).
// - CRM_LOOKUP_KEY_V<n>: fingerprint keys, kept apart from the encryption keys (founder search decision, 1 Dec).
//   HKDF derives HMAC-SHA-256 keys for exact-match lookup hashes and for the two partial-search fingerprints
//   (email domain, last four phone digits). Nothing readable is stored. Every hash includes the ministry id,
//   so the same address gives unrelated hashes in two ministries.
// Versions only ever increase (V1, V2, V3 ... V9). At most two versions of a family are configured at once; the highest is
// current. Lookups try every configured version, current first ("dual-key lookup", pack §6 item 6).
//
// Opening an envelope is restricted: only the audited opener (crm-contact-decrypt.ts) imports openIdentifierEnvelope
// (source guard in tests/unit/crm-contact-crypto.test.ts).

export const identifierKinds = ["email", "phone", "social"] as const;
export type IdentifierKind = typeof identifierKinds[number];
const versions = ["v1", "v2", "v3", "v4", "v5", "v6", "v7", "v8", "v9"] as const;
export type CrmKeyVersion = typeof versions[number];
type Family = "CRM_CONTACT_KEK" | "CRM_LOOKUP_KEY";
export type { CrmKeyEnvironment };

const kekFormat = /^[a-f0-9]{64}$/i;
const uuid = z.uuid();
const text = new TextEncoder();
const salt = text.encode("harvest-crm-contact");
const base64 = (value: ArrayBuffer | Uint8Array) => Buffer.from(value instanceof Uint8Array ? value : new Uint8Array(value)).toString("base64");
const bytes = (value: string) => Uint8Array.from(Buffer.from(value, "base64"));
const bindingFormat = /^crm-identifier:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:(email|phone|social)$/;

export const identifierEnvelopeSchema = z.object({
  version: z.literal(1), purpose: z.literal("crm-identifier"), keyVersion: z.enum(versions),
  binding: z.string().regex(bindingFormat),
  iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  ciphertext: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(2000),
  wrapIv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
  wrappedKey: z.string().regex(/^[A-Za-z0-9+/]{64}$/),
}).strict();
export type IdentifierEnvelope = z.infer<typeof identifierEnvelopeSchema>;
export const lookupHashFormat = /^v[1-9]:[a-f0-9]{64}$/;

/**
 * The one normalization used for storage, duplicate checks and lookups (same rule as public.crm_identifier_normalize):
 * email trimmed of spaces and lowercased; social handle without leading @, lowercased; phone with spaces, brackets, dots and
 * dashes removed, in the international format as entered (the CRM input requires +E.164; no country is guessed).
 */
export function normalizeIdentifier(kind: IdentifierKind, value: string) {
  // ASCII spaces only, exactly like PostgreSQL btrim(): other whitespace is kept on both sides (inputs refuse it anyway).
  const trimmed = value.replace(/^ +| +$/g, "");
  if (kind === "email") return trimmed.toLowerCase();
  if (kind === "social") return trimmed.replace(/^@+/, "").toLowerCase();
  return trimmed.replace(/[\s().-]/g, "");
}

/**
 * Binds an envelope to its identifier row (a random id the application chooses before sealing) and its kind, so a copied
 * envelope cannot be opened under another row. The ministry is not part of the binding: public sign-up paths seal before the
 * database has resolved the ministry. The database refuses changes to a row's ministry, id and kind, and the audited opener
 * refuses rows from another ministry.
 */
export function identifierBinding(identifierId: string, kind: IdentifierKind) {
  return `crm-identifier:${uuid.parse(identifierId).toLowerCase()}:${z.enum(identifierKinds).parse(kind)}`;
}

function readFamily(source: CrmKeyEnvironment, family: Family) {
  const configured = versions.flatMap((version) => {
    const value = source[`${family}_V${version.slice(1)}` as keyof CrmKeyEnvironment] || undefined;
    return value ? [[version, value] as const] : [];
  });
  if (!configured.length) return null;
  if (configured.length > 2 || configured.some(([, value]) => !kekFormat.test(value)) ||
      new Set(configured.map(([, value]) => value.toLowerCase())).size !== configured.length) {
    throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  }
  return { keys: Object.fromEntries(configured) as Partial<Record<CrmKeyVersion, string>>, current: configured.at(-1)![0] };
}
function environment(env?: CrmKeyEnvironment): CrmKeyEnvironment {
  if (env) return env;
  const settings = workerSettings.getStore();
  if (settings) return settings.crmContactKeys;
  // Outside a worker-settings context: a production process never reads keys from its environment (hard-off).
  if (process.env.HARVEST_ENV === "production") return {};
  return Object.fromEntries(crmKeyNames.map((name) => [name, process.env[name]]));
}
function readKeys(env?: CrmKeyEnvironment) {
  const source = environment(env);
  const sealing = readFamily(source, "CRM_CONTACT_KEK"), lookup = readFamily(source, "CRM_LOOKUP_KEY");
  if (!sealing && !lookup) return null;
  // Both families are configured together; a fingerprint key never repeats an encryption key.
  if (!sealing || !lookup) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  const sealingValues = Object.values(sealing.keys).map((value) => value!.toLowerCase());
  if (Object.values(lookup.keys).some((value) => sealingValues.includes(value!.toLowerCase()))) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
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
/** The key version new fingerprints use, or undefined when no key is configured. */
export const crmLookupKeyVersion = (env?: CrmKeyEnvironment) => readKeys(env)?.lookup.current;
/** True when this process can seal and look up CRM contact details. */
export const crmContactKeysAvailable = (env?: CrmKeyEnvironment) => readKeys(env) !== null;

async function rootKey(config: FamilyConfig, version: CrmKeyVersion) {
  const secret = config.keys[version];
  if (!secret) throw new Error("CRM_CONTACT_KEY_UNAVAILABLE");
  return crypto.subtle.importKey("raw", Uint8Array.from(Buffer.from(secret, "hex")), "HKDF", false, ["deriveKey", "deriveBits"]);
}
const hkdf = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt, info: text.encode(info) });
// Derived keys are cached per secret and use (non-extractable CryptoKeys and fingerprint key bytes), so a batch such as a
// 1,000-row import does not repeat the HKDF work for every value. The cache holds nothing a configured secret does not.
const derived = new Map<string, Promise<unknown>>();
function cached<T>(secret: string | undefined, info: string, make: () => Promise<T>): Promise<T> {
  if (!secret) return make();
  const key = `${secret.toLowerCase()}:${info}`;
  let value = derived.get(key) as Promise<T> | undefined;
  if (!value) {
    if (derived.size > 64) derived.clear();
    value = make();
    value.catch(() => derived.delete(key));
    derived.set(key, value);
  }
  return value;
}
async function wrappingKey(config: KeyConfig, version: CrmKeyVersion) {
  return cached(config.sealing.keys[version], `wrap:${version}`, async () => crypto.subtle.deriveKey(hkdf(`crm-identifier-wrap:${version}`), await rootKey(config.sealing, version),
    { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]));
}
/** lookup: exact match on the whole normalized value; domain and last4: the two partial-search fingerprints. */
type Fingerprint = "lookup" | "domain" | "last4";
/** The derived HMAC key bytes for one use and version. The root fingerprint key never leaves this module. */
async function lookupKeyBytes(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint) {
  const bits = await cached(config.lookup.keys[version], `bits:${use}:${version}`, async () =>
    new Uint8Array(await crypto.subtle.deriveBits(hkdf(`crm-identifier-${use}:${version}`), await rootKey(config.lookup, version), 256)));
  return new Uint8Array(bits);
}
async function lookupKey(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint) {
  return cached(config.lookup.keys[version], `hmac:${use}:${version}`, async () =>
    crypto.subtle.importKey("raw", await lookupKeyBytes(config, version, use), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]));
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

const controlCharacters = /[\u0000-\u001f\u007f]/;
/** Seals one identifier value under the current key version, with a fresh random data key. */
export async function sealIdentifier(value: string, binding: string, env?: CrmKeyEnvironment): Promise<IdentifierEnvelope> {
  if (typeof value !== "string" || !value.length || value.length > 254 || controlCharacters.test(value)) throw new Error("CRM_CONTACT_VALUE_INVALID");
  if (!bindingFormat.test(binding)) throw new Error("CRM_CONTACT_ENVELOPE_INVALID");
  const config = requiredKeys(env);
  const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(dataParameters(binding, iv), dataKey, text.encode(JSON.stringify({ value })));
  // Never return an envelope that the opener would refuse.
  return identifierEnvelopeSchema.parse({ version: 1, purpose: "crm-identifier", binding, iv: base64(iv), ciphertext: base64(ciphertext), ...await wrap(dataKey, binding, config) });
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
  if (Number(envelope.keyVersion.slice(1)) > Number(config.sealing.current.slice(1))) throw new Error("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  return { ...envelope, ...await wrap(await unwrap(envelope, config, true), envelope.binding, config) };
}

async function hashUnder(config: KeyConfig, version: CrmKeyVersion, use: Fingerprint, tenantId: string, kind: IdentifierKind, input: string) {
  // Same input as public.crm_identifier_hashes in SQL: "<ministry id>:<kind>:<value>" (the id and kind contain no colon).
  const mac = await crypto.subtle.sign("HMAC", await lookupKey(config, version, use), text.encode(`${uuid.parse(tenantId).toLowerCase()}:${kind}:${input}`));
  return `${version}:${Buffer.from(mac).toString("hex")}`;
}
const versionOrder = (config: KeyConfig) =>
  [config.lookup.current, ...versions.filter((version) => version !== config.lookup.current && config.lookup.keys[version])];

/**
 * The part a partial search may match: the email domain (it must contain a dot), or the last four digits of a phone
 * number. Social handles have none. Same rule as public.crm_identifier_search_part. A subdomain is its own domain.
 */
export function searchPart(kind: IdentifierKind, normalized: string) {
  if (kind === "email") {
    const at = normalized.lastIndexOf("@"), domain = normalized.slice(at + 1);
    return at > 0 && /^[^@]+\.[^@]+$/.test(domain) ? domain : null;
  }
  if (kind === "phone") { const digits = normalized.replace(/\D/g, ""); return digits.length >= 4 ? digits.slice(-4) : null; }
  return null;
}
const partUse = (kind: IdentifierKind): Fingerprint => kind === "email" ? "domain" : "last4";

/** What a new identifier row stores: the exact-match hash and the partial-search fingerprint (current version). */
export async function identifierHashes(tenantId: string, kind: IdentifierKind, value: string, env?: CrmKeyEnvironment) {
  const config = requiredKeys(env), version = config.lookup.current;
  const normalized = normalizeIdentifier(kind, value), part = searchPart(kind, normalized);
  return {
    lookupHash: await hashUnder(config, version, "lookup", tenantId, kind, normalized),
    searchHash: part === null ? null : await hashUnder(config, version, partUse(kind), tenantId, kind, part),
  };
}
/** Every exact-match hash an existing identifier may be stored under: the current version first, then any other configured version. */
export async function lookupHashes(tenantId: string, kind: IdentifierKind, value: string, env?: CrmKeyEnvironment) {
  const config = requiredKeys(env), normalized = normalizeIdentifier(kind, value);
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
 * The derived fingerprint keys (never a root key or an encryption key) for the database's own matching, for the
 * transaction-local setting app.crm_lookup_keys (same pattern as the newsletter suppression keys). Current version first.
 * Install it only in the transaction that needs it. Like any session setting it is visible to SQL in that transaction and
 * to server-side statement logging with parameters, so that logging must stay off where real data is processed: with the
 * exact-match key, a stored hash can be tested against guessed addresses or phone numbers (a dictionary attack). A backup
 * or database copy alone holds no key.
 */
export async function sqlLookupKeys(env?: CrmKeyEnvironment) {
  const config = requiredKeys(env);
  const uses: Fingerprint[] = ["lookup", "domain", "last4"];
  const entries = await Promise.all(uses.map(async (use) => [use, await Promise.all(versionOrder(config).map(async (version) =>
    [version, Buffer.from(await lookupKeyBytes(config, version, use)).toString("hex")]))] as const));
  return JSON.stringify(Object.fromEntries(entries));
}
