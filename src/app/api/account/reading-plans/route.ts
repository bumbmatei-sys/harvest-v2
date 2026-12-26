import { z } from "zod";
import { followReadingPlan, listMyReadingPlans } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

export const GET = readingPlanRoute<object>(async ({ db, user }) => ({ plans: await listMyReadingPlans(db, user) }));
export const POST = readingPlanRoute<object>(({ db, user, body }) => {
  const { planId, startDate } = z.strictObject({ planId: z.string(), startDate: z.string().optional() }).parse(body);
  return followReadingPlan(db, user, planId, startDate);
}, { write: true });
