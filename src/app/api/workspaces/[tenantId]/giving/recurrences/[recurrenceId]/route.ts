import { fundraisingRoute } from "@/server/fundraising-route";
import { changeGivingRecurrenceEnd, changeGivingRecurrenceTerms, skipGivingOccurrence } from "@/server/giving-recurrences";

export const PATCH = fundraisingRoute<{ tenantId: string; recurrenceId: string }>(
  async (db, user, { tenantId, recurrenceId }, request) => {
    const body: unknown = await request.json();
    // The end date, or the amount and frequency; each input is strict, so a mixed body is refused.
    return body && typeof body === "object" && "endsOn" in body ? changeGivingRecurrenceEnd(db, user, tenantId, recurrenceId, body)
      : changeGivingRecurrenceTerms(db, user, tenantId, recurrenceId, body);
  }, "write",
);
export const POST = fundraisingRoute<{ tenantId: string; recurrenceId: string }>(
  async (db, user, { tenantId, recurrenceId }, request) => skipGivingOccurrence(db, user, tenantId, recurrenceId, await request.json()), "write",
);

export const runtime = "nodejs";
