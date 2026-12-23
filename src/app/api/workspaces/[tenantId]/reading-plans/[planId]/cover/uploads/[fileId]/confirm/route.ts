import { confirmPlanCoverUpload } from "@/server/reading-plan-covers";
import { readingPlanRoute } from "@/server/reading-plans-http";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; planId: string; fileId: string };
export const POST = readingPlanRoute<Params>(({ db, user, params }) => confirmPlanCoverUpload(db, user, params, params.fileId, imageStorage()), { write: true });
