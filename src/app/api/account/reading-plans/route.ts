import { z } from "zod";
import { followReadingPlan, listMyReadingPlans } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

export const GET = readingPlanRoute<object>(async ({ db, user }) => ({ plans: await listMyReadingPlans(db, user) }));
export const POST = readingPlanRoute<object>(({ db, user, body }) => followReadingPlan(db, user, z.strictObject({ planId: z.string() }).parse(body).planId), { write: true });
