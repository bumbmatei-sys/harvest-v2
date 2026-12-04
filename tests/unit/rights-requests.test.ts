import { describe, expect, it } from "vitest";
import type { Database } from "../../src/db/client";
import { apiDenialRoute } from "../../src/lib/api-denial-route";
import { createRightsRequest, extensionReasons, refusalReasons, rightsKinds, updateRightsRequest } from "../../src/server/crm-rights-requests";
import { setContactRestriction } from "../../src/server/crm-restrictions";
import { exportContactForRequest, notIncluded } from "../../src/server/crm-rights-export";
import { decideConsent } from "../../src/server/consent-gate";

// Input validation runs before any database work: this database fails the test if it is touched.
const untouched = new Proxy({}, { get: () => { throw new Error("database touched"); } }) as Database;
const tenant = "00000000-0000-4000-8000-000000000001", id = "00000000-0000-4000-8000-000000000002";
const update = (patch: Record<string, unknown>) => updateRightsRequest(untouched, "user", tenant, { id, version: 1, verification: "verified", outcome: null, ...patch });

describe("rights register input (policy pack §7)", () => {
  it("names the Art. 15-21 request types and Art. 12 reason codes, and nothing free-text", () => {
    expect(rightsKinds).toEqual(["access", "erasure", "correction", "restriction", "objection", "portability"]);
    expect(extensionReasons).toEqual(["complexity", "number_of_requests"]);
    expect(refusalReasons).toEqual(["manifestly_unfounded", "excessive", "identity_not_verified", "legal_exemption"]);
  });

  it("refuses unknown kinds, request text and bad person ids before touching the database", async () => {
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "deletion" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "access", note: "free text" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "access", contactId: "someone" })).rejects.toMatchObject({ name: "ZodError" });
    // A receipt date may be in the past (a letter logged late), but not in the future and not more than a year back.
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "access", receivedAt: new Date(Date.now() + 3_600_000).toISOString() })).rejects.toMatchObject({ status: 400, details: { reason: "received_at" } });
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "access", receivedAt: new Date(Date.now() - 366 * 86_400_000).toISOString() })).rejects.toMatchObject({ status: 400, details: { reason: "received_at" } });
    await expect(createRightsRequest(untouched, "user", tenant, { kind: "access", receivedAt: "1 Nov" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("refuses a free deadline, a refusal without a code and a code without a refusal", async () => {
    await expect(update({ deadline: new Date().toISOString() })).rejects.toMatchObject({ name: "ZodError" });
    await expect(update({ outcome: "refused" })).rejects.toMatchObject({ status: 400, details: { reason: "refusal_reason" } });
    await expect(update({ outcome: "fulfilled", refusalReason: "excessive" })).rejects.toMatchObject({ status: 400 });
    await expect(update({ outcome: "refused", refusalReason: "too_busy" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(update({ extension: { reason: "workload", deadline: new Date().toISOString() } })).rejects.toMatchObject({ name: "ZodError" });
    await expect(update({ extension: { reason: "complexity", deadline: "next month" } })).rejects.toMatchObject({ name: "ZodError" });
    await expect(update({ verification: "pending", outcome: "fulfilled" })).rejects.toMatchObject({ name: "ZodError" });
  });

  it("validates restriction and export input before touching the database", async () => {
    await expect(setContactRestriction(untouched, "user", tenant, id, { restricted: "true" })).rejects.toMatchObject({ name: "ZodError" });
    await expect(setContactRestriction(untouched, "user", tenant, "not-a-person", { restricted: true })).rejects.toMatchObject({ name: "ZodError" });
    await expect(exportContactForRequest(untouched, "user", tenant, "not-a-request")).rejects.toMatchObject({ name: "ZodError" });
  });

  it("lists every person-linked record the export leaves for the handler to check", () => {
    expect(new Set(notIncluded).size).toBe(notIncluded.length);
    expect(notIncluded).toEqual(expect.arrayContaining(["connect_responses", "crm_form_responses", "ad_leads", "fundraising_pledges"]));
  });

  it("logs the restriction route by template only", () => {
    expect(apiDenialRoute(`/api/workspaces/${tenant}/contacts/${id}/restriction`)).toBe("/api/workspaces/:tenantId/contacts/:contactId/restriction");
    expect(apiDenialRoute(`/api/workspaces/${tenant}/rights-requests/${id}/export`)).toBe("/api/workspaces/:tenantId/rights-requests");
  });

  it("keeps the pure ledger decision unchanged (restriction is read by mayContact, not inferred from the ledger)", () => {
    expect(decideConsent([], "marketing", "email")).toEqual({ allowed: false, reason: "consent_missing", event: null });
  });
});
