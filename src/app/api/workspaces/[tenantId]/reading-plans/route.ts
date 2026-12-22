import { createReadingPlan, listMinistryReadingPlans } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

type Params = { tenantId: string };
export const GET = readingPlanRoute<Params>(async ({ db, user, params }) => ({ plans: await listMinistryReadingPlans(db, user, params.tenantId) }));
export const POST = readingPlanRoute<Params>(({ db, user, params, body }) => createReadingPlan(db, user, params.tenantId, body), { write: true, status: 201 });
