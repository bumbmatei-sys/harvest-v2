import { setReadingDay, unfollowReadingPlan } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

type Params = { planId: string };
export const PATCH = readingPlanRoute<Params>(({ db, user, params, body }) => setReadingDay(db, user, params.planId, body), { write: true });
export const DELETE = readingPlanRoute<Params>(({ db, user, params }) => unfollowReadingPlan(db, user, params.planId), { write: true });
