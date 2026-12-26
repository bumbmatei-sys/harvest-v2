import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { sourceFiles } from "../../scripts/source-guards";
import {
  crmContactKeyVersion, identifierBinding, identifierHashes, lookupHashFormat, lookupHashes, normalizeIdentifier,
  openIdentifierEnvelope, rewrapIdentifier, sealIdentifier, searchHashes, searchPart, sqlLookupKeys,
} from "../../src/server/crm-contact-crypto";
import { CRM_DECRYPT_ACTION, openIdentifiers } from "../../src/server/crm-contact-decrypt";
import { readWorkerSettings } from "../../src/server/worker-settings";

const k1 = "1".repeat(64), k2 = "2".repeat(64), l1 = "3".repeat(64), l2 = "4".repeat(64);
const v1 = { CRM_CONTACT_KEK_V1: k1, CRM_LOOKUP_KEY_V1: l1 };
const both = { CRM_CONTACT_KEK_V1: k1, CRM_CONTACT_KEK_V2: k2, CRM_LOOKUP_KEY_V1: l1, CRM_LOOKUP_KEY_V2: l2 };
const currentLookupHash = async (t: string, kind: "email" | "phone" | "social", value: string, env = v1) => (await identifierHashes(t, kind, value, env)).lookupHash;
const tenant = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002";
const rowId = "00000000-0000-4000-8000-0000000000aa";
const binding = identifierBinding(rowId, "email");
const otherRow = "00000000-0000-4000-8000-0000000000bb";

describe("CRM contact-detail envelopes", () => {
  it("seals and opens a value bound to its row and kind", async () => {
    const envelope = await sealIdentifier("Ana@Example.org", binding, v1);
    expect(envelope).toMatchObject({ version: 1, purpose: "crm-identifier", keyVersion: "v1", binding });
    // The envelope is random base64, which now and then spells "Ana" by chance; "@" and "." are not in that alphabet, so these can only be a leak.
    expect(JSON.stringify(envelope)).not.toMatch(/@|example\.org/i);
    expect(Buffer.from(envelope.ciphertext, "base64").toString("latin1")).not.toContain("Ana@");
    expect(await openIdentifierEnvelope(envelope, binding, v1)).toBe("Ana@Example.org");
  });
  it("refuses another binding, a tampered value and a missing key", async () => {
    const envelope = await sealIdentifier("+40 700 000 000", binding, v1);
    await expect(openIdentifierEnvelope(envelope, identifierBinding(otherRow, "email"), v1)).rejects.toThrow();
    await expect(openIdentifierEnvelope({ ...envelope, binding: identifierBinding(rowId, "phone") }, identifierBinding(rowId, "phone"), v1)).rejects.toThrow();
    const flipped = Buffer.from(envelope.ciphertext, "base64"); flipped[0] ^= 1;
    await expect(openIdentifierEnvelope({ ...envelope, ciphertext: flipped.toString("base64") }, binding, v1)).rejects.toThrow();
    await expect(openIdentifierEnvelope(envelope, binding, { CRM_CONTACT_KEK_V2: k2, CRM_LOOKUP_KEY_V1: l1 })).rejects.toThrow("CRM_CONTACT_KEY_UNAVAILABLE");
    await expect(sealIdentifier("a@b.c", binding, {})).rejects.toThrow("CRM_CONTACT_KEY_UNAVAILABLE");
  });
  it("refuses a swapped data key, a changed IV and a relabelled key version", async () => {
    const [a, b] = await Promise.all([sealIdentifier("a@example.org", binding, both), sealIdentifier("b@example.org", binding, both)]);
    await expect(openIdentifierEnvelope({ ...a, wrappedKey: b.wrappedKey, wrapIv: b.wrapIv }, binding, both)).rejects.toThrow();
    await expect(openIdentifierEnvelope({ ...a, iv: b.iv }, binding, both)).rejects.toThrow();
    await expect(openIdentifierEnvelope({ ...a, keyVersion: "v1" }, binding, both)).rejects.toThrow();
  });
  it("never writes an envelope the opener would refuse", async () => {
    await expect(sealIdentifier("\u0001".repeat(254), binding, v1)).rejects.toThrow("CRM_CONTACT_VALUE_INVALID");
    await expect(sealIdentifier("a@b.c", "crm-identifier:x:email", v1)).rejects.toThrow("CRM_CONTACT_ENVELOPE_INVALID");
    const longest = await sealIdentifier("é".repeat(254), binding, v1);
    expect(await openIdentifierEnvelope(longest, binding, v1)).toBe("é".repeat(254));
    expect(identifierBinding(rowId.toUpperCase(), "email")).toBe(binding);
  });
  it("uses a fresh data key and IV for every value", async () => {
    const [a, b] = await Promise.all([sealIdentifier("same@example.org", binding, v1), sealIdentifier("same@example.org", binding, v1)]);
    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.wrappedKey).not.toBe(b.wrappedKey);
  });
  it("rejects invalid or repeated key configuration", async () => {
    await expect(sealIdentifier("a@b.c", binding, { ...v1, CRM_CONTACT_KEK_V1: "short" })).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
    await expect(sealIdentifier("a@b.c", binding, { ...v1, CRM_CONTACT_KEK_V2: k1.toUpperCase() })).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
    // The fingerprint key is separate: it must be configured, and may never repeat an encryption key.
    await expect(sealIdentifier("a@b.c", binding, { CRM_CONTACT_KEK_V1: k1 })).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
    await expect(sealIdentifier("a@b.c", binding, { CRM_CONTACT_KEK_V1: k1, CRM_LOOKUP_KEY_V1: k1 })).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
    expect(crmContactKeyVersion({})).toBeUndefined();
    expect(crmContactKeyVersion(both)).toBe("v2");
  });
  it("rotates to ever higher versions, with the two families independent", async () => {
    const next = { CRM_CONTACT_KEK_V2: k2, CRM_CONTACT_KEK_V3: "5".repeat(64), CRM_LOOKUP_KEY_V1: l1 };
    const sealed = await sealIdentifier("ana@example.org", binding, next);
    expect(sealed.keyVersion).toBe("v3");
    expect((await rewrapIdentifier(await sealIdentifier("ana@example.org", binding, both), next)).keyVersion).toBe("v3");
    expect((await identifierHashes(tenant, "email", "ana@example.org", next)).lookupHash.startsWith("v1:")).toBe(true);
    await expect(sealIdentifier("a@b.c", binding, { ...next, CRM_CONTACT_KEK_V1: k1 })).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  });
  it("rotation re-wraps the data key without changing the value, and refuses to downgrade", async () => {
    const old = await sealIdentifier("ana@example.org", binding, v1);
    const next = await rewrapIdentifier(old, both);
    expect(next.keyVersion).toBe("v2");
    expect(next.ciphertext).toBe(old.ciphertext);
    expect(await openIdentifierEnvelope(next, binding, { CRM_CONTACT_KEK_V2: k2, CRM_LOOKUP_KEY_V1: l1 })).toBe("ana@example.org");
    await expect(rewrapIdentifier(next, v1)).rejects.toThrow("CRM_CONTACT_KEY_CONFIGURATION_INVALID");
  });
});

describe("CRM lookup hashes", () => {
  it("are deterministic, ministry-separated and kind-separated", async () => {
    const a = await currentLookupHash(tenant, "email", "ana@example.org", v1);
    expect(a).toMatch(lookupHashFormat);
    expect(await currentLookupHash(tenant, "email", "ana@example.org", v1)).toBe(a);
    expect(await currentLookupHash(other, "email", "ana@example.org", v1)).not.toBe(a);
    expect(await currentLookupHash(tenant, "social", "ana@example.org", v1)).not.toBe(a);
    expect(a.slice(3)).not.toContain(Buffer.from("ana").toString("hex"));
  });
  it("try the current version first and every other configured version during rotation", async () => {
    const [current, previous] = await lookupHashes(tenant, "phone", "+40700000000", both);
    expect(current.startsWith("v2:")).toBe(true);
    expect(previous).toBe(await currentLookupHash(tenant, "phone", "+40700000000"));
    expect(await lookupHashes(tenant, "phone", "+40700000000", v1)).toHaveLength(1);
  });
  it("normalize the same way for storage and lookups", () => {
    expect(normalizeIdentifier("email", " Ana@Example.ORG ")).toBe("ana@example.org");
    expect(normalizeIdentifier("social", "@Harvest")).toBe("harvest");
    expect(normalizeIdentifier("phone", " +40 (700) 000-000.000 ")).toBe("+40700000000000");
    expect(normalizeIdentifier("phone", "+40 700 000 000")).toBe("+40700000000");
  });
  it("store partial-search fingerprints for the email domain and the last four phone digits only", async () => {
    expect(searchPart("email", "ana@mail.example.org")).toBe("mail.example.org");
    expect(searchPart("phone", "+40700001234")).toBe("1234");
    expect(searchPart("social", "harvest")).toBeNull();
    expect(searchPart("email", "ana@localhost")).toBeNull();
    expect(await identifierHashes(tenant, "email", " Ana@Example.org ", v1)).toEqual(await identifierHashes(tenant, "email", "ana@example.org", v1));
    const ana = await identifierHashes(tenant, "email", "ana@example.org", v1), bo = await identifierHashes(tenant, "email", "bo@example.org", v1);
    expect(ana.searchHash).toBe(bo.searchHash);
    expect(ana.searchHash).not.toBe(ana.lookupHash);
    expect(await searchHashes(tenant, "email", "@Example.ORG", v1)).toEqual([ana.searchHash]);
    const phone = await identifierHashes(tenant, "phone", "+40700001234", v1);
    expect(await searchHashes(tenant, "phone", "1234", v1)).toEqual([phone.searchHash]);
    expect((await identifierHashes(other, "phone", "+40700001234", v1)).searchHash).not.toBe(phone.searchHash);
    expect((await identifierHashes(tenant, "social", "harvest", v1)).searchHash).toBeNull();
    await expect(searchHashes(tenant, "phone", "123", v1)).rejects.toThrow("CRM_CONTACT_SEARCH_INVALID");
    await expect(searchHashes(tenant, "email", "example", v1)).rejects.toThrow("CRM_CONTACT_SEARCH_INVALID");
  });
});

describe("database fingerprint keys", () => {
  it("hand the database derived keys only, current version first", async () => {
    const keys = JSON.parse(await sqlLookupKeys(both)) as Record<string, [string, string][]>;
    expect(Object.keys(keys)).toEqual(["lookup", "domain", "last4"]);
    expect(keys.lookup.map(([version]) => version)).toEqual(["v2", "v1"]);
    const all = Object.values(keys).flat().map(([, hex]) => hex);
    expect(new Set(all).size).toBe(6);
    for (const secret of [k1, k2, l1, l2]) expect(all).not.toContain(secret);
    const { createHmac } = await import("node:crypto");
    const expected = createHmac("sha256", Buffer.from(keys.lookup[1][1], "hex")).update(`${tenant}:email:ana@example.org`).digest("hex");
    expect(await currentLookupHash(tenant, "email", "ana@example.org")).toBe(`v1:${expected}`);
  });
});

describe("audited opener", () => {
  const fakeTx = (fail = false) => {
    const inserted: unknown[] = [];
    const tx = { insert: () => ({ values: async (value: unknown) => { if (fail) throw new Error("audit down"); inserted.push(value); } }) };
    return { tx: tx as never, inserted };
  };
  it("writes one counts-only audit row before releasing values", async () => {
    const valueEnvelope = await sealIdentifier("ana@example.org", binding, v1);
    const { tx, inserted } = fakeTx();
    const opened = await openIdentifiers(tx, { tenantId: tenant, userId: "u1" }, "crm-view", [{ id: rowId, tenantId: tenant, kind: "email", valueEnvelope }], v1);
    expect(opened).toEqual([{ id: rowId, tenantId: tenant, kind: "email", value: "ana@example.org" }]);
    expect(inserted).toEqual([{ tenantId: tenant, actorId: "u1", action: CRM_DECRYPT_ACTION, metadata: { purpose: "crm-view", count: "1" } }]);
    expect(JSON.stringify(inserted)).not.toContain("ana");
  });
  it("fails closed when the audit cannot be written, and refuses rows from another ministry", async () => {
    const valueEnvelope = await sealIdentifier("ana@example.org", binding, v1);
    const row = { id: rowId, tenantId: tenant, kind: "email" as const, valueEnvelope };
    await expect(openIdentifiers(fakeTx(true).tx, { tenantId: tenant, userId: "u1" }, "crm-view", [row], v1)).rejects.toThrow("audit down");
    const foreign = fakeTx();
    await expect(openIdentifiers(foreign.tx, { tenantId: other, userId: "u1" }, "crm-view", [row], v1)).rejects.toThrow("CRM_DECRYPT_SCOPE_INVALID");
    expect(foreign.inserted).toEqual([]);
    await expect(openIdentifiers(fakeTx().tx, { tenantId: tenant, userId: "" }, "crm-view", [row], v1)).rejects.toThrow("CRM_DECRYPT_ACTOR_REQUIRED");
    const { tx, inserted } = fakeTx();
    expect(await openIdentifiers(tx, { tenantId: tenant, userId: "u1" }, "crm-view", [], v1)).toEqual([]);
    expect(inserted).toEqual([]);
  });
  it("only the audited opener imports the raw opener", () => {
    // Two audited exceptions: worker sends open ciphertext that a database function released after committing its own
    // audit row (crm-identifiers.ts, releaseWorkerEmail), and the operator's seal and rotation command writes one audit
    // row per batch (crm-identifier-maintenance.ts).
    const allowed = ["src/server/crm-contact-crypto.ts", "src/server/crm-contact-decrypt.ts", "src/server/crm-identifiers.ts", "src/server/crm-identifier-maintenance.ts"];
    const offenders = sourceFiles("src").filter((file) => /\.tsx?$/.test(file) && !allowed.includes(file))
      .filter((file) => /\bopenIdentifierEnvelope\b/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("production hard-off", () => {
  it("a production process seals nothing even with keys in its environment", async () => {
    for (const [name, value] of Object.entries(both)) vi.stubEnv(name, value);
    try {
      expect(crmContactKeyVersion()).toBe("v2");
      vi.stubEnv("HARVEST_ENV", "production");
      expect(crmContactKeyVersion()).toBeUndefined();
      await expect(sealIdentifier("a@b.c", binding)).rejects.toThrow("CRM_CONTACT_KEY_UNAVAILABLE");
    } finally { vi.unstubAllEnvs(); }
  });
});

describe("worker settings", () => {
  const env = (stage: "production" | "staging") => ({
    HARVEST_ENV: stage, HARVEST_PRODUCTION_ORIGIN: "https://production.example.invalid",
    BETTER_AUTH_URL: stage === "production" ? "https://production.example.invalid" : "https://staging.example.invalid",
    APP_DATABASE_NAME: "fixture", APP_HYPERDRIVE: { connectionString: "postgres://harvest_app@127.0.0.1/fixture" },
    BETTER_AUTH_SECRET: "a".repeat(40), FILE_GRANT_SECRET: "b".repeat(40), RESEND_API_KEY: "c".repeat(40),
    EMAIL_FROM: "fixture@example.invalid", FILES: { get: vi.fn(), put: vi.fn() },
  });
  it("passes CRM keys outside production, keeps them off in production and refuses reusing a Connect key", () => {
    expect(readWorkerSettings({ ...env("staging"), CRM_CONTACT_KEK_V1: k1, CRM_LOOKUP_KEY_V1: l1 } as never).crmContactKeys)
      .toMatchObject({ CRM_CONTACT_KEK_V1: k1, CRM_CONTACT_KEK_V2: undefined, CRM_LOOKUP_KEY_V1: l1, CRM_LOOKUP_KEY_V2: undefined });
    expect(readWorkerSettings({ ...env("production"), ...both } as never).crmContactKeys).toEqual({});
    expect(() => readWorkerSettings({ ...env("staging"), CRM_CONTACT_KEK_V1: k1, CONTACT_KEK_V2: k1.toUpperCase() } as never)).toThrow("WORKER_CONFIGURATION_INVALID");
  });
});
