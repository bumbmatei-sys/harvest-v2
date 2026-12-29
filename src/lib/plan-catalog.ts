// Ministry plan catalog (Free, Starter, Pro, Max; the stored id of Max stays "organization"): the limits and feature gates of docs/prd/freemium-pricing-business-model.md
// section 3, with the founder's names of 24 Dec 2026.
//
// Pure data and arithmetic: no database or environment access, so server code and client components share one source. Limits are per
// ministry. "unlimited" means no Harvest cap; it never promises unlimited third-party usage. Storage is in decimal bytes (1 GB = 1,000,000,000
// bytes), as the pricing PRD's illustrations are.
//
// Prices are the public list prices in whole US cents before tax, per ministry. They are shown, never charged: no billing, provider or checkout reads them,
// and the paid plans are not offered for purchase (Dodo stays gated).
//
// This file ships to the browser and a public copy may later be made from it: public figures only (no costs, ceilings or provider prices), and no
// server, React or environment import.

export const planIds = ["free", "starter", "pro", "organization"] as const;
export type PlanId = (typeof planIds)[number];

// Counted by the usage service in src/server/plans.ts. Each meter counts canonical records once (see that file's contract).
export const meterIds = [
  "seats", "contacts", "activeProjects", "tasks", "communities", "communityMembers", "courses", "digitalProducts", "activeEvents",
  "activeForms", "qrCodes", "activeFundraisers", "storageBytes", "socialAccounts", "newsletterSends", "automations", "autoDmRuns", "managedAds",
] as const;
export type MeterId = (typeof meterIds)[number];

// Feature gates the plan decides. A gate refuses the paid feature on a plan below it; it never switches on anything that is hard-off elsewhere.
export const featureIds = ["websiteBuilder", "customDomain", "officeIntegrations", "customRoles", "multiCampus", "externalBlogs"] as const;
export type FeatureId = (typeof featureIds)[number];

export type Limit = number | "unlimited";
export type MeterState = "ok" | "warn80" | "warn95" | "full";

export const MB = 1_000_000;
export const GB = 1_000 * MB;

/** What the screens say about buying a plan. It only changes what is shown; it never switches billing on. */
export type PlanState = "open" | "coming_soon" | "hidden";
/** `yearlyCents` is the whole year's price: twelve times a whole-dollar month (founder, 24 December 2026). */
export type PlanPrice = { monthlyCents: number; yearlyCents: number };

type PlanDefinition = { label: string; state: PlanState; price: PlanPrice; commercialFeeBps: number; limits: Record<MeterId, Limit>; features: Record<FeatureId, boolean> };

export const recommendedPlan: PlanId = "pro";

export const planCatalog: Record<PlanId, PlanDefinition> = {
  free: {
    label: "Free",
    state: "open", price: { monthlyCents: 0, yearlyCents: 0 }, commercialFeeBps: 800,
    limits: {
      seats: 1, contacts: 100, activeProjects: 1, tasks: 50, communities: 1, communityMembers: 50, courses: 1, digitalProducts: 1,
      activeEvents: 1, activeForms: 1, qrCodes: 1, activeFundraisers: 1, storageBytes: 250 * MB, socialAccounts: 0, newsletterSends: 0, automations: 0,
      autoDmRuns: 0, managedAds: 0,
    },
    features: { websiteBuilder: false, customDomain: false, officeIntegrations: false, customRoles: false, multiCampus: false, externalBlogs: false },
  },
  starter: {
    label: "Starter",
    state: "coming_soon", price: { monthlyCents: 1_900, yearlyCents: 20_400 }, commercialFeeBps: 400,
    limits: {
      seats: 2, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: 3, communityMembers: 500, courses: 6,
      digitalProducts: 6, activeEvents: 10, activeForms: 10, qrCodes: 10, activeFundraisers: 5, storageBytes: 10 * GB, socialAccounts: 2,
      newsletterSends: 5_000, automations: 5, autoDmRuns: 100, managedAds: 10,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: false, multiCampus: false, externalBlogs: true },
  },
  pro: {
    label: "Pro",
    state: "coming_soon", price: { monthlyCents: 4_900, yearlyCents: 52_800 }, commercialFeeBps: 200,
    limits: {
      seats: 5, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: 12, communityMembers: 5_000,
      courses: "unlimited", digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited", qrCodes: "unlimited",
      activeFundraisers: "unlimited", storageBytes: 25 * GB, socialAccounts: 4, newsletterSends: 15_000, automations: 50, autoDmRuns: 250, managedAds: 25,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: true, multiCampus: false, externalBlogs: true },
  },
  organization: {
    label: "Max",
    state: "coming_soon", price: { monthlyCents: 9_900, yearlyCents: 106_800 }, commercialFeeBps: 0,
    limits: {
      seats: 15, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited", communities: "unlimited", communityMembers: 20_000,
      courses: "unlimited", digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited", qrCodes: "unlimited",
      activeFundraisers: "unlimited", storageBytes: 50 * GB, socialAccounts: 8, newsletterSends: 30_000, automations: 200, autoDmRuns: 1_000, managedAds: 100,
    },
    features: { websiteBuilder: true, customDomain: true, officeIntegrations: true, customRoles: true, multiCampus: true, externalBlogs: true },
  },
};

export type BillingInterval = "month" | "year";
/** The plans that will be bought one day; "Tell me when it opens" is kept for one of these. */
export const paidPlanIds = ["starter", "pro", "organization"] as const;
export type PaidPlanId = (typeof paidPlanIds)[number];

/** What paid plans will be able to add later (pricing PRD section 4). Shown with a price and no button: nothing can be bought. */
export const planExtras = [
  { id: "admin", cents: 500, once: false },
  { id: "connection", cents: 800, once: false },
  { id: "storage", cents: 200, once: false, bytes: 25 * GB },
  { id: "newsletter", cents: 400, once: true, emails: 10_000 },
] as const;
/** A one-time pack is good for this many months. */
export const packMonths = 12;

/** The price a month, in cents, as it is shown: a year's price is twelve whole-dollar months. */
export function monthlyShare(plan: PlanId, interval: BillingInterval): number {
  const { monthlyCents, yearlyCents } = planCatalog[plan].price;
  return interval === "year" ? yearlyCents / 12 : monthlyCents;
}

/** "10% off": the smallest whole percentage a year saves on any paid plan, so the label never promises more than a plan gives. */
export function yearlyDiscountPercent(): number {
  return Math.min(...planIds.map((id) => planCatalog[id].price).filter((price) => price.monthlyCents > 0)
    .map((price) => Math.floor(100 - (price.yearlyCents * 100) / (price.monthlyCents * 12))));
}

export function planLimit(plan: PlanId, meter: MeterId): Limit {
  return planCatalog[plan].limits[meter];
}

export function planCommercialFeeBps(plan: PlanId): number {
  return planCatalog[plan].commercialFeeBps;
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
