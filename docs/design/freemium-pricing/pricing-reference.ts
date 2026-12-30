/**
 * Design reference ONLY. See docs/prd/freemium-pricing-business-model.md and docs/design/freemium-pricing/unit-economics.md.
 * No production billing, provider calls or activation. The app's own source is src/lib/plan-catalog.ts.
 * Plan and add-on money is integer USD cents. Provider rates are USD and may be fractions of a cent.
 * Run it to print the tables in unit-economics.md: npx tsx docs/design/freemium-pricing/unit-economics.run.ts
 */
/** `organization` is the stored id of the plan now called Max. Existing rows keep it. */
export type PlanId = "free" | "starter" | "pro" | "organization";
export type PaidPlanId = Exclude<PlanId, "free">;
export type Capacity = number | "unlimited";
type Plan = {
  label: string;
  monthlyCents: number;
  annualCents: number;
  commercialFeeBps: number;
  limits: {
    admins: Capacity; contacts: Capacity; activeProjects: Capacity; tasks: Capacity;
    communities: Capacity; activeCommunityMembers: Capacity; courses: Capacity;
    digitalProducts: Capacity; activeEvents: Capacity; activeForms: Capacity;
    qrCodes: Capacity; activeFundraisers: Capacity; storageMB: Capacity;
    externalConnections: Capacity; monthlyNewsletterSends: Capacity; monthlyNotificationEmails: Capacity; automations: Capacity;
    monthlySocialMessages: Capacity; monthlyAutomationRuns: Capacity; managedAds: Capacity;
  };
  /** Internal provider spending ceiling (models plus assistant tool calls). Never shown to customers. */
  aiBudgetMicroUsd: number;
  templates: "basic" | "all";
  analytics: "basic" | "standard" | "advanced";
  publicPage: "basic" | "full";
  websiteBuilder: boolean; customDomain: boolean; officeIntegrations: boolean;
  customRoles: boolean; multiCampus: boolean; advancedOrganizationPermissions: boolean;
  extendedIntegrations: boolean; prioritySupport: boolean;
};
/** Shown as "10% off". The yearly price is a whole-dollar month times twelve, stored per plan, never calculated from this. */
export const annualDiscountBps = 1_000;
export const recommendedPlan: PlanId = "pro";
export const defaultInterval = "year";
export const personal = { monthlyCents: 0, independentOfWorkspaceSubscription: true } as const;
export const plans = {
  free: {
    label: "Free", monthlyCents: 0, annualCents: 0, commercialFeeBps: 800,
    limits: { admins: 1, contacts: 100, activeProjects: 1, tasks: 50, communities: 1,
      activeCommunityMembers: 50, courses: 1, digitalProducts: 1, activeEvents: 1,
      activeForms: 1, qrCodes: 1, activeFundraisers: 1, storageMB: 250,
      externalConnections: 0, monthlyNewsletterSends: 0, monthlyNotificationEmails: 0, automations: 0, monthlySocialMessages: 0, monthlyAutomationRuns: 0, managedAds: 0 },
    aiBudgetMicroUsd: 0, templates: "basic", analytics: "basic", publicPage: "basic",
    websiteBuilder: false, customDomain: false, officeIntegrations: false,
    customRoles: false, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  starter: {
    label: "Starter", monthlyCents: 1_900, annualCents: 20_400, commercialFeeBps: 400,
    limits: { admins: 2, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: 3, activeCommunityMembers: 500, courses: 6, digitalProducts: 6,
      activeEvents: 10, activeForms: 10, qrCodes: 10, activeFundraisers: 5, storageMB: 10_000,
      externalConnections: 2, monthlyNewsletterSends: 5_000, monthlyNotificationEmails: 1_000, automations: 5,
      monthlySocialMessages: 1_000, monthlyAutomationRuns: 100, managedAds: 10 },
    aiBudgetMicroUsd: 550_000, templates: "all", analytics: "standard", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: false, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  pro: {
    label: "Pro", monthlyCents: 4_900, annualCents: 52_800, commercialFeeBps: 200,
    limits: { admins: 5, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: 12, activeCommunityMembers: 5_000, courses: "unlimited",
      digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited",
      qrCodes: "unlimited", activeFundraisers: "unlimited", storageMB: 25_000,
      externalConnections: 4, monthlyNewsletterSends: 15_000, monthlyNotificationEmails: 2_000, automations: 50,
      monthlySocialMessages: 2_500, monthlyAutomationRuns: 250, managedAds: 25 },
    aiBudgetMicroUsd: 1_250_000, templates: "all", analytics: "advanced", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: true, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  organization: {
    label: "Max", monthlyCents: 9_900, annualCents: 106_800, commercialFeeBps: 0,
    limits: { admins: 15, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: "unlimited", activeCommunityMembers: 20_000, courses: "unlimited",
      digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited",
      qrCodes: "unlimited", activeFundraisers: "unlimited", storageMB: 50_000,
      externalConnections: 8, monthlyNewsletterSends: 30_000, monthlyNotificationEmails: 3_000, automations: 200,
      monthlySocialMessages: 5_000, monthlyAutomationRuns: 1_000, managedAds: 100 },
    aiBudgetMicroUsd: 1_500_000, templates: "all", analytics: "advanced", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: true, multiCampus: true, advancedOrganizationPermissions: true,
    extendedIntegrations: true, prioritySupport: true,
  },
} as const satisfies Record<PlanId, Plan>;
export const paidPlanIds = ["starter", "pro", "organization"] as const satisfies readonly PaidPlanId[];
export const allMinistryPlans = {
  basicPermissions: true, givingRecords: true, followUpWithinLimits: true,
  churchDirectory: true, ministersDirectory: true, authorizedDataExport: true,
  donationPlatformFeeBps: 0, freeOfferPlatformFeeBps: 0,
} as const;
/** Paid plans only. `directCostUsd` is the provider cost at the rates in `rates`, before card fees, infrastructure and support. */
export const addOns = {
  adminSeat: { cents: 500, quantity: 1, kind: "monthly", directCostUsd: null },
  storage25GB: { cents: 200, quantity: 25_000, kind: "monthly", directCostUsd: 0.4625 },
  storage50GB: { cents: 400, quantity: 50_000, kind: "monthly", directCostUsd: 0.925 },
  storage100GB: { cents: 800, quantity: 100_000, kind: "monthly", directCostUsd: 1.85 },
  externalConnection: { cents: 800, quantity: 1, kind: "monthly", directCostUsd: 1 },
  managedAds100: { cents: 400, quantity: 100, kind: "monthly", directCostUsd: 1 },
  newsletter10k: { cents: 400, quantity: 10_000, kind: "pack", directCostUsd: 1 },
  newsletter25k: { cents: 1_000, quantity: 25_000, kind: "pack", directCostUsd: 2.5 },
  newsletter50k: { cents: 2_000, quantity: 50_000, kind: "pack", directCostUsd: 5 },
  assistantToolCalls1k: { cents: 800, quantity: 1_000, kind: "pack", directCostUsd: 2 },
  notificationEmails5k: { cents: 700, quantity: 5_000, kind: "pack", directCostUsd: 1.75 },
  socialMessages10k: { cents: 400, quantity: 10_000, kind: "pack", directCostUsd: 1 },
  automationRuns1k: { cents: 800, quantity: 1_000, kind: "pack", directCostUsd: 2 },
  aiCredits: { cents: 500, quantity: 1, kind: "pack", directCostUsd: 1.25 },
} as const;

export function annualPriceCents(plan: PlanId): number {
  return plans[plan].annualCents;
}
export function monthlyEffectiveCents(plan: PlanId, annual: boolean): number {
  return annual ? annualPriceCents(plan) / 12 : plans[plan].monthlyCents;
}
export function illustrativeCommercialTotalCents(plan: PlanId, eligibleVolumeCents: number): number {
  if (!Number.isSafeInteger(eligibleVolumeCents) || eligibleVolumeCents < 0) throw new RangeError("Invalid sales volume");
  return plans[plan].monthlyCents + Math.round(eligibleVolumeCents * plans[plan].commercialFeeBps / 10_000);
}

// ---- Provider rates checked 24 December 2026 (sources in unit-economics.md) ----
// Amazon SES note (verified Dec 2026; NOT added to directCostUsd/rate math below yet):
// - Tenant Management à la carte: $0.005/month/tenant + $0.005/1,000 emails.
// - Old 3,000/month SES free tier ended July 21, 2026 for new AWS accounts (replaced by general AWS Free Tier credits).
export const rates = {
  newsletterPer1k: { flat: 0.10, newAccountDefault: 0.16 },
  notificationPer1k: 0.35,
  storagePerGBMonth: 0.0185,
  socialMessage: 0.0001, automationRun: 0.002, managedAd: 0.01,
  connection: { freeCount: 2, bands: [{ upTo: 10, usd: 6 }, { upTo: 100, usd: 3 }, { upTo: Infinity, usd: 1 }] },
  card: { percent: 0.04, subscription: 0.005, international: 0.015, fixed: 0.40 },
} as const;

/** What the provider bills Harvest in total for `count` connected accounts across every ministry, per month. */
export function connectionBillUsd(count: number): number {
  let total = 0, from = 0;
  for (const band of rates.connection.bands) { total += Math.max(0, Math.min(count, band.upTo) - from) * band.usd; from = band.upTo; }
  return Math.max(0, total - rates.connection.freeCount * rates.connection.bands[0].usd);
}
/** Card fees are charged on the total including tax. */
export function cardFeeUsd(priceUsd: number, options: { international?: boolean; taxRate?: number } = {}): number {
  const percent = rates.card.percent + rates.card.subscription + (options.international ? rates.card.international : 0);
  return priceUsd * (1 + (options.taxRate ?? 0)) * percent + rates.card.fixed;
}
/** The founder's monthly cost estimate per plan (24 December 2026). Infrastructure is what is left after the measured parts. */
export const founderMonthlyCostUsd: Record<PaidPlanId, number> = { starter: 5.53, pro: 12.83, organization: 27.04 };
export type Scenario = { connectionUsd?: number; newsletterPer1k?: number; international?: boolean; taxRate?: number; annual?: boolean; use?: number; extras?: boolean };
/** Included social messages, automation runs and managed ads at list price; the founder's estimate did not hold them. */
export function extrasUsd(plan: PaidPlanId): number {
  const { limits } = plans[plan];
  return limits.monthlySocialMessages * rates.socialMessage + limits.monthlyAutomationRuns * rates.automationRun + limits.managedAds * rates.managedAd;
}
export function meteredCostUsd(plan: PaidPlanId, s: Scenario = {}): number {
  const { limits, aiBudgetMicroUsd } = plans[plan];
  return (limits.externalConnections * (s.connectionUsd ?? 1) + limits.monthlyNewsletterSends / 1_000 * (s.newsletterPer1k ?? rates.newsletterPer1k.flat)
    + limits.monthlyNotificationEmails / 1_000 * rates.notificationPer1k + limits.storageMB / 1_000 * rates.storagePerGBMonth + aiBudgetMicroUsd / 1e6
    + (s.extras ? extrasUsd(plan) : 0)) * (s.use ?? 1);
}
export function infrastructureUsd(plan: PaidPlanId): number {
  return founderMonthlyCostUsd[plan] - meteredCostUsd(plan) - cardFeeUsd(plans[plan].monthlyCents / 100);
}
export function margin(plan: PaidPlanId, s: Scenario = {}) {
  const months = s.annual ? 12 : 1, revenue = (s.annual ? annualPriceCents(plan) : plans[plan].monthlyCents) / 100;
  const cost = (meteredCostUsd(plan, s) + infrastructureUsd(plan)) * months + cardFeeUsd(revenue, s);
  return { revenue, cost, profit: revenue - cost, percent: (revenue - cost) / revenue * 100 };
}
export const paidMix: Record<PaidPlanId, number> = { starter: 0.7, pro: 0.25, organization: 0.05 };
/** All paying ministries together, with the provider's real banded bill and free ministries carried by the paying ones. */
export function wholeBusiness(input: { paying: number; use: number; freePerPaying?: number; freeCostUsd?: number }) {
  const average = (value: (plan: PaidPlanId) => number) => paidPlanIds.reduce((sum, plan) => sum + paidMix[plan] * value(plan), 0);
  const connections = Math.round(input.paying * input.use * average((plan) => plans[plan].limits.externalConnections));
  const revenue = input.paying * average((plan) => plans[plan].monthlyCents / 100);
  const other = input.paying * average((plan) => meteredCostUsd(plan, { extras: true, connectionUsd: 0, newsletterPer1k: rates.newsletterPer1k.newAccountDefault, use: input.use })
    + infrastructureUsd(plan) + cardFeeUsd(plans[plan].monthlyCents / 100));
  const free = input.paying * (input.freePerPaying ?? 0) * (input.freeCostUsd ?? 0);
  const profit = revenue - other - connectionBillUsd(connections) - free;
  return { connections, perConnection: connections ? connectionBillUsd(connections) / connections : 0, revenue, profit, percent: profit / revenue * 100 };
}
export function quotaState(cap: Capacity, used: number) {
  if (!Number.isFinite(used) || used < 0) throw new RangeError("Invalid usage");
  if (cap === "unlimited") return "unlimited";
  if (used >= cap) return "at-limit";
  if (used >= cap * 0.95) return "95-percent";
  if (used >= cap * 0.8) return "80-percent";
  return "available";
}
// Warnings are UX examples only; production quota enforcement needs atomic server checks.
