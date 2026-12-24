import { deleteService, getService, saveService } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
type Params = { tenantId: string; serviceId: string };
export const GET = servicesRoute<Params>(({ db, user, params }) => getService(db, user, params.tenantId, params.serviceId));
export const PUT = servicesRoute<Params>(({ db, user, params, body }) => saveService(db, user, params.tenantId, params.serviceId, body), true);
export const DELETE = servicesRoute<Params>(({ db, user, params }) => deleteService(db, user, params.tenantId, params.serviceId), true);
