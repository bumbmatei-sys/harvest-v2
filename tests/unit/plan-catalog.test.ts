import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { socialUploadLimits } from "../../src/lib/social/upload-limits";
import { GB, MB, exceedsLimit, meterIds, meterState, planAllowsFeature, planCatalog, planCommercialFeeBps, monthlyShare, planExtras, planIds, planLimit, recommendedPlan, yearlyDiscountPercent } from "../../src/lib/plan-catalog";
import { planEnforcementEnabled } from "../../src/server/plans";

// The limits are docs/prd/freemium-pricing-business-model.md section 3 (PR #589), copied as written so a change to the catalog shows here.
describe("plan catalog (PR #589 section 3)", () => {
  it("matches the agreed commercial transaction fee basis points (PRD section 5)", () => {
    expect(planIds.map((id) => planCommercialFeeBps(id))).toEqual([800, 400, 200, 0]);
  });

  it("matches the agreed limits for every meter", () => {
    expect(planCatalog.free.label).toBe("Free");
    expect(planCatalog.pro.label).toBe("Pro");
    expect(planCatalog.organization.label).toBe("Max");
    const expected = {
      seats: [1, 2, 5, 15],
      contacts: [100, "unlimited", "unlimited", "unlimited"],
      activeProjects: [1, "unlimited", "unlimited", "unlimited"],
      tasks: [50, "unlimited", "unlimited", "unlimited"],
      communities: [1, 3, 12, "unlimited"],
      communityMembers: [50, 500, 5_000, 20_000],
      courses: [1, 6, "unlimited", "unlimited"],
      digitalProducts: [1, 6, "unlimited", "unlimited"],
      activeEvents: [1, 10, "unlimited", "unlimited"],
      activeForms: [1, 10, "unlimited", "unlimited"],
      qrCodes: [1, 10, "unlimited", "unlimited"],
      activeFundraisers: [1, 5, "unlimited", "unlimited"],
      storageBytes: [250 * MB, 10 * GB, 25 * GB, 50 * GB],
      socialAccounts: [0, 2, 4, 8],
      newsletterSends: [0, 5_000, 15_000, 30_000],
      automations: [0, 5, 50, 200],
      autoDmRuns: [0, 100, 250, 1_000],
      managedAds: [0, 10, 25, 100],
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

describe("public prices and names", () => {
  it("has the agreed monthly and yearly prices in whole cents", () => {
    expect(planIds.map((id) => [planCatalog[id].price.monthlyCents, planCatalog[id].price.yearlyCents])).toEqual([[0, 0], [1900, 20400], [4900, 52800], [9900, 106800]]);
  });

  it("makes a year twelve whole-dollar months and at least 10% below twelve monthly payments", () => {
    for (const id of planIds) {
      const { monthlyCents, yearlyCents } = planCatalog[id].price;
      expect(yearlyCents % 1200, id).toBe(0);
      expect(yearlyCents * 10, id).toBeLessThanOrEqual(monthlyCents * 12 * 9);
    }
  });

  it("lists the extras' prices and never promises more than a year saves", () => {
    expect(planExtras.map((extra) => [extra.id, extra.cents])).toEqual([["admin", 500], ["connection", 800], ["storage", 200], ["newsletter", 400]]);
    expect(yearlyDiscountPercent()).toBe(10);
    expect(monthlyShare("pro", "year")).toBe(4400);
    expect(monthlyShare("pro", "month")).toBe(4900);
  });

  it("opens only Free, recommends Pro and keeps the stored ids", () => {
    expect(planIds).toEqual(["free", "starter", "pro", "organization"]);
    expect(planIds.map((id) => planCatalog[id].state)).toEqual(["open", "coming_soon", "coming_soon", "coming_soon"]);
    expect(planIds.map((id) => planCatalog[id].label)).toEqual(["Free", "Starter", "Pro", "Max"]);
    expect(recommendedPlan).toBe("pro");
  });

  it("ships to the browser and a public copy: no imports and no cost figures", () => {
    const source = readFileSync("src/lib/plan-catalog.ts", "utf8");
    expect(source).not.toMatch(/^\s*(import|export .* from)\b|require\(|process\.env/m);
    expect(source).not.toMatch(/\b(margin|ceiling|providerPrice|costCents)\b\s*:/i);
  });
});

// Settings, onboarding and messages take every figure and plan name from the catalog, so a changed number cannot be left behind in a sentence.
describe("plan figures on the screens", () => {
  const messages = JSON.parse(readFileSync("messages/en.json", "utf8")) as Record<string, unknown>;
  const strings = (value: unknown, path: string): [string, string][] => typeof value === "string" ? [[path, value]]
    : Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => strings(child, `${path}.${key}`));
  const planStrings = [...strings(messages.Plans, "Plans"), ...strings((messages.Onboarding as Record<string, unknown>).plan, "Onboarding.plan")];

  it("types no limit or price into a plan message", () => {
    expect(planStrings.filter(([, text]) => /\d/.test(text))).toEqual([]);
  });

  it("names the plans as the catalog does, and never Professional or Organization", () => {
    expect((messages.Plans as { names: Record<string, string> }).names).toEqual(Object.fromEntries(planIds.map((id) => [id, planCatalog[id].label])));
    expect(planStrings.filter(([, text]) => /\bProfessional\b|\bOrganization\b/.test(text))).toEqual([]);
  });

  it("types no limit or price into the screens that list plans", () => {
    for (const file of ["src/components/plan/plan-panel.tsx", "src/components/plan/plan-price.tsx", "src/components/plan/plan-lines.ts", "src/components/onboarding/plan-step.tsx"]) {
      // Sizes of the unit (1e6, 1e9) are the only large numbers allowed.
      const literals = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "").match(/(?<![\w.-])\d[\d_]{2,}(?![\w.])/g)?.filter((value) => !["100", "200", "260", "1200", "600"].includes(value)) ?? [];
      expect(literals, file).toEqual([]);
    }
  });
});

describe("social upload ceiling", () => {
  it("is the largest plan's storage, in the app and in the database trigger", () => {
    const largest = Math.max(...planIds.map((id) => Number(planLimit(id, "storageBytes"))));
    expect(socialUploadLimits.ministryBytes).toBe(largest);
    // The last migration that creates the trigger is the one the database runs.
    const created = readdirSync("drizzle").filter((name) => name.endsWith(".sql")).sort()
      .flatMap((name) => [...readFileSync(`drizzle/${name}`, "utf8").matchAll(/EXECUTE FUNCTION public\.guard_social_upload_limits\('(\d+)','(\d+)'\)/g)]).at(-1)!;
    expect([Number(created[1]), Number(created[2])]).toEqual([socialUploadLimits.unfinished, socialUploadLimits.ministryBytes]);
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
  it("follows the switch in production as everywhere, and is off without it", () => {
    expect(planEnforcementEnabled({ HARVEST_ENV: "production", HARVEST_PLAN_ENFORCEMENT: "enforced" })).toBe(true);
    expect(planEnforcementEnabled({ HARVEST_ENV: "production" })).toBe(false);
    expect(planEnforcementEnabled({ HARVEST_ENV: "staging", HARVEST_PLAN_ENFORCEMENT: "enforced" })).toBe(true);
  });
});
