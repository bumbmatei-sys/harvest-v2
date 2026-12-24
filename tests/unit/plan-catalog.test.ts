import { describe, expect, it } from "vitest";
import { GB, MB, exceedsLimit, meterIds, meterState, planAllowsFeature, planCatalog, planLimit } from "../../src/lib/plan-catalog";
import { planEnforcementEnabled } from "../../src/server/plans";

// The limits are docs/prd/freemium-pricing-business-model.md section 3 (PR #589), copied as written so a change to the catalog shows here.
describe("plan catalog (PR #589 section 3)", () => {
  it("matches the agreed limits for every meter", () => {
    expect(planCatalog.free.label).toBe("Free");
    expect(planCatalog.pro.label).toBe("Pro");
    expect(planCatalog.organization.label).toBe("Max");
    const expected = {
      seats: [1, 3, 15, 50],
      contacts: [100, "unlimited", "unlimited", "unlimited"],
      activeProjects: [1, "unlimited", "unlimited", "unlimited"],
      tasks: [50, "unlimited", "unlimited", "unlimited"],
      communities: [1, 5, "unlimited", "unlimited"],
      communityMembers: [50, 500, 5_000, 20_000],
      courses: [1, 10, "unlimited", "unlimited"],
      digitalProducts: [1, 10, "unlimited", "unlimited"],
      activeEvents: [1, 10, "unlimited", "unlimited"],
      activeForms: [1, 10, "unlimited", "unlimited"],
      qrCodes: [1, 10, "unlimited", "unlimited"],
      activeFundraisers: [1, 5, "unlimited", "unlimited"],
      storageBytes: [500 * MB, 10 * GB, 50 * GB, 150 * GB],
      socialAccounts: [0, 1, 3, 6],
      newsletterSends: [0, 5_000, 20_000, 50_000],
      automations: [0, 5, 25, 100],
    } as const;
    for (const meter of meterIds) {
      const [free, starter, pro, organization] = expected[meter];
      expect([planLimit("free", meter), planLimit("starter", meter), planLimit("pro", meter), planLimit("organization", meter)], meter)
        .toEqual([free, starter, pro, organization]);
    }
  });

  it("gates the paid features the same way as the PRD matrix", () => {
    const features = ["websiteBuilder", "customDomain", "officeIntegrations", "customRoles", "multiCampus", "externalBlogs"] as const;
    const matrix = {
      free: [false, false, false, false, false, false],
      starter: [true, true, true, false, false, true],
      pro: [true, true, true, true, false, true],
      organization: [true, true, true, true, true, true],
    } as const;
    for (const plan of ["free", "starter", "pro", "organization"] as const) {
      features.forEach((feature, index) => expect(planAllowsFeature(plan, feature), `${plan} ${feature}`).toBe(matrix[plan][index]));
    }
  });
});

describe("meter state thresholds", () => {
  it("reports ok below 80%, warn80 from 80%, warn95 from 95%, and full at the limit", () => {
    expect(meterState(0, 100)).toBe("ok");
    expect(meterState(79, 100)).toBe("ok");
    expect(meterState(80, 100)).toBe("warn80");
    expect(meterState(94, 100)).toBe("warn80");
    expect(meterState(95, 100)).toBe("warn95");
    expect(meterState(99, 100)).toBe("warn95");
    expect(meterState(100, 100)).toBe("full");
    expect(meterState(150, 100)).toBe("full");
  });

  it("uses exact integer boundaries (no float drift on 80% of small limits)", () => {
    // 80% of 5 is 4: 4 of 5 warns, 3 of 5 does not.
    expect(meterState(3, 5)).toBe("ok");
    expect(meterState(4, 5)).toBe("warn80");
    // 95% of 20 is 19: 19 of 20 warns at 95%.
    expect(meterState(18, 20)).toBe("warn80");
    expect(meterState(19, 20)).toBe("warn95");
  });

  it("treats a zero limit as full from the start, and unlimited as ok at any count", () => {
    expect(meterState(0, 0)).toBe("full");
    expect(meterState(0, "unlimited")).toBe("ok");
    expect(meterState(1_000_000, "unlimited")).toBe("ok");
  });

  it("rejects invalid usage", () => {
    expect(() => meterState(-1, 10)).toThrow("PLAN_USAGE_INVALID");
    expect(() => meterState(1.5, 10)).toThrow("PLAN_USAGE_INVALID");
  });
});

describe("capacity arithmetic", () => {
  it("refuses only when the change passes a finite limit", () => {
    expect(exceedsLimit(99, 1, 100)).toBe(false);
    expect(exceedsLimit(100, 1, 100)).toBe(true);
    expect(exceedsLimit(100, 0, 100)).toBe(false);
    expect(exceedsLimit(101, 0, 100)).toBe(true);
    expect(exceedsLimit(0, 0, 0)).toBe(false);
    expect(exceedsLimit(0, 1, 0)).toBe(true);
    expect(exceedsLimit(10_000_000, 10_000_000, "unlimited")).toBe(false);
  });
});

describe("enforcement switch", () => {
  it("is on only when the environment says enforced", () => {
    expect(planEnforcementEnabled({})).toBe(false);
    expect(planEnforcementEnabled({ HARVEST_PLAN_ENFORCEMENT: "" })).toBe(false);
    expect(planEnforcementEnabled({ HARVEST_PLAN_ENFORCEMENT: "on" })).toBe(false);
    expect(planEnforcementEnabled({ HARVEST_PLAN_ENFORCEMENT: "enforced" })).toBe(true);
  });
  it("is hard-off in production, whatever the switch says", () => {
    expect(planEnforcementEnabled({ HARVEST_ENV: "production", HARVEST_PLAN_ENFORCEMENT: "enforced" })).toBe(false);
    expect(planEnforcementEnabled({ HARVEST_ENV: "staging", HARVEST_PLAN_ENFORCEMENT: "enforced" })).toBe(true);
  });
});
