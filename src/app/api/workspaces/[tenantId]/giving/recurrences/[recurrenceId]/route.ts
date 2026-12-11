import { fundraisingRoute } from "@/server/fundraising-route";
import { changeGivingRecurrenceEnd } from "@/server/giving-recurrences";

export const PATCH = fundraisingRoute<{ tenantId: string; recurrenceId: string }>(
  async (db, user, { tenantId, recurrenceId }, request) => changeGivingRecurrenceEnd(db, user, tenantId, recurrenceId, await request.json()), "write",
);

export const runtime = "nodejs";
