import { GB, MB, meterIds, type Limit, type MeterId, type MeterState, type PlanId } from "./plan-catalog";

// The shapes the usage route returns (src/server/plans.ts MinistryUsage). Kept here so client screens do not import the server module.
export type MeterUsageView = { meter: MeterId; used: number; limit: Limit; state: MeterState };
export type PlanUsageView = { plan: PlanId; override: "all_features" | null; enforced: boolean; meters: Record<MeterId, MeterUsageView> };

/** Every meter, in the catalog's order (people and records first, the paid-only meters last). */
export const usageMeters: readonly MeterId[] = meterIds;

/** Storage in whole decimal units: GB from one GB up (one decimal place), otherwise MB. */
export function storageUnit(bytes: number): { unit: "gb" | "mb"; value: number } {
  if (bytes >= GB) return { unit: "gb", value: Math.round((bytes / GB) * 10) / 10 };
  return { unit: "mb", value: Math.round(bytes / MB) };
}

/** A meter this plan does not include at all (Free gives the paid-only meters zero): shown as not included, never as full. */
export function isNotIncluded(usage: MeterUsageView) {
  return usage.limit === 0;
}

/** Share of the limit in use for the tick bar, capped at 100 so an over-limit count (after a downgrade) still shows its real number. */
export function percentUsed(used: number, limit: number) {
  if (limit <= 0) return 0;
  return Math.min(100, Math.floor((used * 100) / limit));
}
