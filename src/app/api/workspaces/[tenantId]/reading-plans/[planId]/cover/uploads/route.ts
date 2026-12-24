import { createPlanCoverUpload } from "@/server/reading-plan-covers";
import { readingPlanRoute } from "@/server/reading-plans-http";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; planId: string };
export const POST = readingPlanRoute<Params>(({ db, user, params, body }) => createPlanCoverUpload(db, user, params, body, imageStorage(user)), { write: true, status: 201 });
