import { decideReadingPlan } from "@/server/reading-plans";
import { readingPlanStaffRoute } from "@/server/reading-plans-http";

export const POST = readingPlanStaffRoute<{ planId: string }>(({ db, user, params, body }) => decideReadingPlan(db, user, params.planId, body), { write: true });
