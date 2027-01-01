import { describe, expect, it, vi } from "vitest";
import {
  associateTenantResource,
  buildCreateConfigurationSetBody,
  buildEnsureSesTenantBody,
  createConfigurationSet,
  deleteSesTenant,
  ensureSesTenant,
  getTenantStatus,
  sesConfigurationSetName,
  sesTenantName,
  setTenantSendingStatus,
} from "../../src/server/newsletter-campaigns/ses-tenants";

const tenantId = "11111111-2222-3333-4444-555555555555";
const controlEnv = {
  SES_CONTROL_ACCESS_KEY_ID: "AKIACTRLKEY987654321",
  SES_CONTROL_SECRET_ACCESS_KEY: "control-secret",
  SES_ACCESS_KEY_ID: "AKIASENDKEY123456789",
  SES_SECRET_ACCESS_KEY: "send-secret",
  SES_REGION: "eu-central-1",
};

describe("ses-tenants", () => {
  it("builds deterministic AWS-safe names and rejects non-UUID tenant ids", () => {
    expect(sesTenantName(tenantId)).toBe(`harvest-${tenantId}`);
    expect(sesConfigurationSetName(tenantId)).toBe(`harvest-cs-${tenantId}`);
    expect(() => sesTenantName("not-a-uuid")).toThrow("SES_TENANT_ID_INVALID");
    expect(() => sesConfigurationSetName("../bad")).toThrow("SES_TENANT_ID_INVALID");
  });

  it("includes per-tenant BOUNCE and COMPLAINT suppression attributes", () => {
    expect(buildEnsureSesTenantBody(tenantId)).toMatchObject({
      TenantName: `harvest-${tenantId}`,
      SuppressionAttributes: { SuppressedReasons: ["BOUNCE", "COMPLAINT"] },
    });
    expect(buildCreateConfigurationSetBody(tenantId)).toMatchObject({
      ConfigurationSetName: `harvest-cs-${tenantId}`,
      SuppressionOptions: { SuppressedReasons: ["BOUNCE", "COMPLAINT"] },
    });
  });

  it("refuses all live calls by default because SES_TENANT_MANAGEMENT_ENABLED is false", async () => {
    const spy = vi.fn(() => { throw new Error("network must not be called"); });
    await expect(ensureSesTenant(controlEnv, tenantId, { transport: spy })).rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    await expect(createConfigurationSet(controlEnv, tenantId, { transport: spy })).rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    await expect(associateTenantResource(controlEnv, tenantId, "arn:aws:ses:eu-central-1:123456789012:identity/church.org", { transport: spy }))
      .rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    await expect(getTenantStatus(controlEnv, tenantId, { transport: spy })).rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    await expect(setTenantSendingStatus(controlEnv, tenantId, "paused", { transport: spy })).rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    await expect(deleteSesTenant(controlEnv, tenantId, { transport: spy })).rejects.toThrow("SES_TENANT_MANAGEMENT_DISABLED");
    expect(spy).not.toHaveBeenCalled();
  });

  it("maps tenant sending statuses and exercises endpoints when explicitly enabled in unit tests", async () => {
    const seen: string[] = [];
    const transport: typeof fetch = async (input, init) => {
      seen.push(`${init?.method ?? "GET"} ${String(input)}`);
      if ((init?.method ?? "GET") === "GET") {
        return new Response(JSON.stringify({ TenantId: "tn-123", SendingStatus: "DISABLED" }), { status: 200 });
      }
      if (init?.method === "POST" && String(input).endsWith("/v2/email/tenants")) {
        return new Response(JSON.stringify({ TenantId: "tn-123", SendingStatus: "ENABLED" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    };

    const opts = { transport, enabled: true, now: new Date("2026-12-30T10:00:00Z") };
    const created = await ensureSesTenant(controlEnv, tenantId, opts);
    expect(created).toEqual({ tenantName: `harvest-${tenantId}`, tenantId: "tn-123", sendingStatus: "active", rawStatus: "ENABLED" });

    const cs = await createConfigurationSet(controlEnv, tenantId, opts);
    expect(cs.configurationSetName).toBe(`harvest-cs-${tenantId}`);

    const assoc = await associateTenantResource(controlEnv, tenantId, "arn:aws:ses:eu-central-1:123456789012:identity/church.org", opts);
    expect(assoc.associated).toBe(true);

    const status = await getTenantStatus(controlEnv, tenantId, opts);
    expect(status.sendingStatus).toBe("paused");

    const updated = await setTenantSendingStatus(controlEnv, tenantId, "suspended", opts);
    expect(updated.sendingStatus).toBe("suspended");

    const deleted = await deleteSesTenant(controlEnv, tenantId, opts);
    expect(deleted.deleted).toBe(true);
    expect(seen).toHaveLength(6);
  });
});
