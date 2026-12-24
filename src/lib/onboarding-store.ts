import { z } from "zod";
import { audiences } from "./audience";
import { goalIds } from "./first-run";
import { paidPlanIds, type PaidPlanId } from "./plan-catalog";

/** The values the onboarding tables hold (0348): the SQL checks list exactly these, and a test compares them. */
export const resumeSteps = ["type", "goal", "name", "plan"] as const;
export const wishPlans = paidPlanIds;
export type WishPlan = PaidPlanId;
export const wishIntervals = ["month", "year"] as const;
export type WishInterval = (typeof wishIntervals)[number];
/** A row older than this is ignored and removed when the person next opens or writes it (no daily clean-up exists). */
export const RESUME_DAYS = 90;

/** A ministry name as the unfinished answers keep it: trimmed, one line, no control characters. Never logged or audited. */
const ministryName = z.string().trim().min(1).max(120).refine((value) => !/\p{Cc}/u.test(value));
export const resumeInput = z.strictObject({
  audience: z.enum(audiences).nullable(), goal: z.enum(goalIds).nullable(), ministryName: ministryName.nullable(), step: z.enum(resumeSteps),
  /** "Tell me when it opens", kept with the person until their ministry exists. */
  wishPlan: z.enum(wishPlans).nullable().optional(), wishInterval: z.enum(wishIntervals).nullable().optional(),
});
export type Resume = z.infer<typeof resumeInput>;
