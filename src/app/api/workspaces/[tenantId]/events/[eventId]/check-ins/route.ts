import { applyEventCheckin, eventCheckinsRoute, listEventCheckins } from "@/server/events";

export const runtime = "nodejs";
type Params = { tenantId: string; eventId: string };

export const GET = eventCheckinsRoute<Params>(({ db, user, params, request }) => {
  const query = new URL(request.url).searchParams;
  return listEventCheckins(db, user, params.tenantId, params.eventId, query.get("after"), query.get("q"));
}, { write: false });

export const POST = eventCheckinsRoute<Params>(({ db, user, params, body }) =>
  applyEventCheckin(db, user, params.tenantId, params.eventId, body), { write: true, maxJsonBytes: 2048 });
