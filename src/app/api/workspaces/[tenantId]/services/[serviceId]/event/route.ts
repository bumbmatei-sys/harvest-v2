import { linkServiceEvent, serviceEventLink } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
type Params = { tenantId: string; serviceId: string };
export const GET = servicesRoute<Params>(({ db, user, params }) => serviceEventLink(db, user, params.tenantId, params.serviceId));
export const PUT = servicesRoute<Params>(({ db, user, params, body }) => linkServiceEvent(db, user, params.tenantId, params.serviceId, body), true);
