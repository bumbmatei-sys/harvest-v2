import { eventCheckinsRoute, markEventGoing } from "@/server/events";

export const runtime = "nodejs";
type Params = { tenantId: string; eventId: string };

/** "Mark as going" for someone at the door who had not said so. Owners and admins, as check-in. */
export const POST = eventCheckinsRoute<Params>(({ db, user, params, body }) => markEventGoing(db, user, params.tenantId, params.eventId, body), { write: true, maxJsonBytes: 1024 });
