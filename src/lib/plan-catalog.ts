// Ministry plan catalog (Free, Starter, Professional, Organization): the limits and feature gates of docs/prd/freemium-pricing-business-model.md
// section 3 (PR #589), with the Professional tier written `pro` as the founder's brief names it (17 Dec 2026).
//
// Pure data and arithmetic: no database or environment access, so server code and client components share one source. Limits are per
// ministry. "unlimited" means no Harvest cap; it never promises unlimited third-party usage. Storage is in decimal bytes (1 GB = 1,000,000,000
// bytes), as the pricing PRD's illustrations are.
//
// The catalog is not a price list: no billing, provider or checkout reads it, and the plans are not offered for purchase (Dodo stays gated).

export const planIds = ["free", "starter", "pro", "organization"] as const;
export type PlanId = (typeof planIds)[number];

// Counted by the usage service in src/server/plans.ts. Each meter counts canonical records once (see that file's contract).
export const meterIds = [
  "seats", "contacts", "activeProjects", "tasks", "communities", "communityMembers", "courses", "digitalProducts", "activeEvents",
  "activeForms", "qrCodes", "activeFundraisers", "storageBytes", "socialAccounts", "newsletterSends", "automations",
] as const;
export type MeterId = (typeof meterIds)[number];

// Feature gates the plan decides. A gate refuses the paid feature on a plan below it; it never switches on anything that is hard-off elsewhere.
export const featureIds = ["websiteBuilder", "customDomain", "officeIntegrations", "customRoles", "multiCampus", "externalBlogs"] as const;
export type FeatureId = (typeof featureIds)[number];

export type Limit = number | "unlimited";
export type MeterState = "ok" | "warn80" | "warn95" | "full";

export const MB = 1_000_000;
export const GB = 1_000 * MB;

type PlanDefinition = { label: string; limits: Record<MeterId, Limit>; features: Record<FeatureId, boolean> };

export const planCatalog: Record<PlanId, PlanDefinition> = {
  free: {
    label: "Free",
    limits: {
      seats: 1, contacts: 100, activeProjects: 1, tasks: 50, communities: 1, communityMembers: 50, courses: 1, digitalProducts: 1,
      activeEvents: 1, activeForms: 1, qrCodes: 1, activeFundraisers: 1, storageBytes: 500 * MB, socialAccounts: 0, newsletterSends: 0, automations: 0,
    },
    features: { websiteBuilder: false, customDomain: false, officeIntegrations: false, customRoles: false, multiCampus: false, externalBlogs: false },
  },
  starter: {
    label: "Starter",
    limits: {
      seats: 3, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: 5, communityMembers: 500, courses: 10,
      digitalProducts: 10, activeEvents: 10, activeForms: 10, qrCodes: 10, activeFundraisers: 5, storageBytes: 10 * GB, socialAccounts: 1,
      newsletterSends: 5_000, automations: 5,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: false, multiCampus: false, externalBlogs: true },
  },
  pro: {
    label: "Professional",
    limits: {
      seats: 15, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: "unlimited", communityMembers: 5_000,
      courses: "unlimited", digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited", qrCodes: "unlimited",
      activeFundraisers: "unlimited", storageBytes: 50 * GB, socialAccounts: 3, newsletterSends: 20_000, automations: 25,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: true, multiCampus: false, externalBlogs: true },
  },
  organization: {
    label: "Organization",
    limits: {
      seats: 50, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: "unlimited", communityMembers: 20_000,
      courses: "unlimited", digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited", qrCodes: "unlimited",
      activeFundraisers: "unlimited", storageBytes: 150 * GB, socialAccounts: 6, newsletterSends: 50_000, automations: 100,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: true, multiCampus: true, externalBlogs: true },
  },
};

export function planLimit(plan: PlanId, meter: MeterId): Limit {
  return planCatalog[plan].limits[meter];
}

export function planAllowsFeature(plan: PlanId, feature: FeatureId): boolean {
  return planCatalog[plan].features[feature];
}

/**
 * The state of a meter at `used`. Integer arithmetic only: 80% and 95% are compared as used × 100 against limit × 80 and × 95.
 * `full` means no further record fits (a limit of 0 is full from the start, which is how a Free ministry shows a paid-only meter).
 */
export function meterState(used: number, limit: Limit): MeterState {
  if (!Number.isSafeInteger(used) || used < 0) throw new RangeError("PLAN_USAGE_INVALID");
  if (limit === "unlimited") return "ok";
  if (used >= limit) return "full";
  if (used * 100 >= limit * 95) return "warn95";
  if (used * 100 >= limit * 80) return "warn80";
  return "ok";
}

/** True when adding `delta` records would pass `limit`. Unlimited never refuses. */
export function exceedsLimit(used: number, delta: number, limit: Limit): boolean {
  return limit !== "unlimited" && used + delta > limit;
}
