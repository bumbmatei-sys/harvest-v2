import { message } from "@/i18n/messages";
import { AccessError } from "@/server/permissions";
import { planCoverUrl, setPlanCover } from "@/server/reading-plan-covers";
import { readingPlanRoute } from "@/server/reading-plans-http";
import { listMinistryReadingPlans } from "@/server/reading-plans";
import { imageStorage } from "@/server/storage";

export const runtime = "nodejs";
type Params = { tenantId: string; planId: string };
export const GET = readingPlanRoute<Params>(async ({ db, user, params }) => {
  // Only the ministry's own staff reach a draft cover through this address; the list call is that check.
  await listMinistryReadingPlans(db, user, params.tenantId);
  const url = await planCoverUrl(db, user, params.planId, true, imageStorage());
  if (!url) throw new AccessError(404, message("Errors.fileNotFound"));
  return { url, expiresIn: 60 };
});
export const PUT = readingPlanRoute<Params>(({ db, user, params, body }) => setPlanCover(db, user, params, body), { write: true });
