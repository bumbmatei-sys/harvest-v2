/**
 * Design reference ONLY. See docs/prd/freemium-pricing-business-model.md.
 * No production billing, provider calls, activation, or final price commitment.
 * All money is integer USD cents unless otherwise noted.
 */
export type PlanId = "free" | "starter" | "professional" | "organization";
export type Capacity = number | "unlimited";
type Plan = {
  label: string;
  monthlyCents: number;
  commercialFeeBps: number;
  limits: {
    admins: Capacity; contacts: Capacity; activeProjects: Capacity; tasks: Capacity;
    communities: Capacity; activeCommunityMembers: Capacity; courses: Capacity;
    digitalProducts: Capacity; activeEvents: Capacity; activeForms: Capacity;
    qrCodes: Capacity; activeFundraisers: Capacity; storageMB: Capacity;
    socialAccounts: Capacity; monthlyNewsletterSends: Capacity; automations: Capacity;
  };
  templates: "basic" | "all";
  ai: "trial" | "limited" | "standard" | "extended";
  analytics: "basic" | "standard" | "advanced";
  publicPage: "basic" | "full";
  websiteBuilder: boolean; customDomain: boolean; officeIntegrations: boolean;
  customRoles: boolean; multiCampus: boolean; advancedOrganizationPermissions: boolean;
  extendedIntegrations: boolean; prioritySupport: boolean;
};
export const personal = { monthlyCents: 0, independentOfWorkspaceSubscription: true } as const;
export const plans = {
  free: {
    label: "Free", monthlyCents: 0, commercialFeeBps: 800,
    limits: { admins: 1, contacts: 100, activeProjects: 1, tasks: 50, communities: 1,
      activeCommunityMembers: 50, courses: 1, digitalProducts: 1, activeEvents: 1,
      activeForms: 1, qrCodes: 1, activeFundraisers: 1, storageMB: 500,
      socialAccounts: 0, monthlyNewsletterSends: 0, automations: 0 },
    templates: "basic", ai: "trial", analytics: "basic", publicPage: "basic",
    websiteBuilder: false, customDomain: false, officeIntegrations: false,
    customRoles: false, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  starter: {
    label: "Starter", monthlyCents: 1900, commercialFeeBps: 400,
    limits: { admins: 3, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: 5, activeCommunityMembers: 500, courses: 10, digitalProducts: 10,
      activeEvents: 10, activeForms: 10, qrCodes: 10, activeFundraisers: 5, storageMB: 10000,
      socialAccounts: 1, monthlyNewsletterSends: 5000, automations: 5 },
    templates: "all", ai: "limited", analytics: "standard", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: false, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  professional: {
    label: "Professional", monthlyCents: 4900, commercialFeeBps: 200,
    limits: { admins: 15, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: "unlimited", activeCommunityMembers: 5000, courses: "unlimited",
      digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited",
      qrCodes: "unlimited", activeFundraisers: "unlimited", storageMB: 50000,
      socialAccounts: 3, monthlyNewsletterSends: 20000, automations: 25 },
    templates: "all", ai: "standard", analytics: "advanced", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: true, multiCampus: false, advancedOrganizationPermissions: false,
    extendedIntegrations: false, prioritySupport: false,
  },
  organization: {
    label: "Organization", monthlyCents: 9900, commercialFeeBps: 0,
    limits: { admins: 50, contacts: "unlimited", activeProjects: "unlimited", tasks: "unlimited",
      communities: "unlimited", activeCommunityMembers: 20000, courses: "unlimited",
      digitalProducts: "unlimited", activeEvents: "unlimited", activeForms: "unlimited",
      qrCodes: "unlimited", activeFundraisers: "unlimited", storageMB: 150000,
      socialAccounts: 6, monthlyNewsletterSends: 50000, automations: 100 },
    templates: "all", ai: "extended", analytics: "advanced", publicPage: "full",
    websiteBuilder: true, customDomain: true, officeIntegrations: true,
    customRoles: true, multiCampus: true, advancedOrganizationPermissions: true,
    extendedIntegrations: true, prioritySupport: true,
  },
} as const satisfies Record<PlanId, Plan>;
export const allMinistryPlans = {
  basicPermissions: true, givingRecords: true, followUpWithinLimits: true,
  churchDirectory: true, ministersDirectory: true, authorizedDataExport: true,
  donationPlatformFeeBps: 0, freeOfferPlatformFeeBps: 0,
} as const;
export const addOns = {
  socialAccount: { cents: 800, quantity: 1, interval: "monthly" },
  newsletterSends: { cents: 400, quantity: 10000, interval: "pack" },
  storageMB: { cents: 200, quantity: 10000, interval: "monthly" },
  adminSeat: { cents: 300, quantity: 1, interval: "monthly" },
  aiCredits: { startingCents: 500, quantity: "TBD" },
} as const;
// Enterprise: negotiated, not a purchasable fixed SKU. SMS/phone/WhatsApp/video: TBD.
// No free-tier add-ons proposed. Paid add-on ceilings/AI credits require review.
// Use decimal MB for this illustration. Meter semantics are not implemented here.

export function annualPriceCents(plan: PlanId): number {
  return plans[plan].monthlyCents * 10;
}
export function monthlyEffectiveCents(plan: PlanId, annual: boolean): number {
  return annual ? annualPriceCents(plan) / 12 : plans[plan].monthlyCents;
}
export function illustrativeCommercialTotalCents(plan: PlanId, eligibleVolumeCents: number): number {
  if (!Number.isSafeInteger(eligibleVolumeCents) || eligibleVolumeCents < 0) throw new RangeError("Invalid sales volume");
  return plans[plan].monthlyCents + Math.round(eligibleVolumeCents * plans[plan].commercialFeeBps / 10000);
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
export type Scenario = {
  activeWorkspaces: number;
  paidConversion: number; // fraction, not percent
  paidMix: { starter: number; professional: number; organization: number }; // fractions summing to 1
  freeDirectCents: number; paidDirectCents: number; fixedOverheadCents: number;
};
export function illustrativeEconomics(s: Scenario) {
  const values = [s.activeWorkspaces, s.paidConversion, s.freeDirectCents, s.paidDirectCents,
    s.fixedOverheadCents, s.paidMix.starter, s.paidMix.professional, s.paidMix.organization];
  if (values.some(v => !Number.isFinite(v) || v < 0) || !Number.isSafeInteger(s.activeWorkspaces) ||
      s.paidConversion > 1 || Math.abs(s.paidMix.starter + s.paidMix.professional + s.paidMix.organization - 1) > 1e-8) {
    throw new RangeError("Invalid scenario");
  }
  const paid = Math.round(s.activeWorkspaces * s.paidConversion);
  const free = s.activeWorkspaces - paid;
  const arpaCents = s.paidMix.starter * plans.starter.monthlyCents +
    s.paidMix.professional * plans.professional.monthlyCents +
    s.paidMix.organization * plans.organization.monthlyCents;
  const revenueCents = Math.round(paid * arpaCents);
  const expenseCents = free * s.freeDirectCents + paid * s.paidDirectCents + s.fixedOverheadCents;
  const denominator = arpaCents - s.paidDirectCents + s.freeDirectCents;
  const breakEvenPaidFraction = s.activeWorkspaces > 0 && denominator > 0
    ? (s.freeDirectCents + s.fixedOverheadCents / s.activeWorkspaces) / denominator : null;
  return { paid, free, arpaCents, revenueCents, expenseCents,
    contributionCents: revenueCents - expenseCents, breakEvenPaidFraction };
}
export const exampleScenario: Scenario = {
  activeWorkspaces: 10000, paidConversion: 0.05,
  paidMix: { starter: 0.7, professional: 0.25, organization: 0.05 },
  freeDirectCents: 50, paidDirectCents: 800, fixedOverheadCents: 200000,
};
// Expected example: 500 paid, 9500 free, $15,250 revenue, $10,750 expenses, $4,500 contribution.
// Excludes discounts, acquisition, taxes, add-ons and commerce. Not a forecast.
// No tests or runtime verification claimed for this reference.
