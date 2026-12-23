import { z } from "zod";
import { deleteReadingPlan, saveReadingPlan, submitReadingPlan, withdrawReadingPlan } from "@/server/reading-plans";
import { readingPlanRoute } from "@/server/reading-plans-http";

type Params = { tenantId: string; planId: string };
const step = z.discriminatedUnion("action", [z.strictObject({ action: z.literal("submit"), version: z.number() }), z.strictObject({ action: z.literal("withdraw") })]);
export const PUT = readingPlanRoute<Params>(({ db, user, params, body }) => saveReadingPlan(db, user, params.tenantId, params.planId, body), { write: true });
export const PATCH = readingPlanRoute<Params>(({ db, user, params, body }) => {
  const input = step.parse(body);
  return input.action === "submit" ? submitReadingPlan(db, user, params.tenantId, params.planId, { version: input.version })
    : withdrawReadingPlan(db, user, params.tenantId, params.planId);
}, { write: true });
export const DELETE = readingPlanRoute<Params>(({ db, user, params }) => deleteReadingPlan(db, user, params.tenantId, params.planId), { write: true });
