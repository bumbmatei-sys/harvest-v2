import { eventSeries, eventsRoute, repeatEvent, saveEventSeries, transitionEventSeries } from "@/server/events";

export const runtime = "nodejs";
type Params = { tenantId: string; eventId: string };
export const GET = eventsRoute<Params>(({ db, user, params }) => eventSeries(db, user, params.tenantId, params.eventId), { write: false });
export const POST = eventsRoute<Params>(({ db, user, params, body }) => repeatEvent(db, user, params.tenantId, params.eventId, body), { write: true });
export const PUT = eventsRoute<Params>(({ db, user, params, body }) => saveEventSeries(db, user, params.tenantId, params.eventId, body), { write: true });
export const PATCH = eventsRoute<Params>(({ db, user, params, body }) => transitionEventSeries(db, user, params.tenantId, params.eventId, body), { write: true });
