import { eventCheckinsRoute, getEventCheckinPass } from "@/server/events";

export const runtime = "nodejs";
export const GET = eventCheckinsRoute<{ tenantId: string; eventId: string }>(({ db, user, params }) =>
  getEventCheckinPass(db, user, params.tenantId, params.eventId), { write: false });
