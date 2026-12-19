import { eventsRoute } from "@/server/events";
import { getEventPublicPage, setEventPublicPage } from "@/server/public-events";

export const runtime = "nodejs";
type Params = { tenantId: string; eventId: string };
export const GET = eventsRoute<Params>(({ db, user, params }) => getEventPublicPage(db, user, params.tenantId, params.eventId), { write: false });
export const PUT = eventsRoute<Params>(({ db, user, params, body }) => setEventPublicPage(db, user, params.tenantId, params.eventId, body), { write: true });
