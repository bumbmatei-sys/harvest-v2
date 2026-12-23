import { saveReadingPlanForLater, unsaveReadingPlan } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

type Params = { planId: string };
export const PUT = readingPlanRoute<Params>(({ db, user, params }) => saveReadingPlanForLater(db, user, params.planId), { write: true });
export const DELETE = readingPlanRoute<Params>(({ db, user, params }) => unsaveReadingPlan(db, user, params.planId), { write: true });
