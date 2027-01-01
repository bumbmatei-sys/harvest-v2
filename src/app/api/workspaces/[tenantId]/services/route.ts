import { createService, listServices } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
type Params = { tenantId: string };
export const GET = servicesRoute<Params>(({ db, user, params }) => listServices(db, user, params.tenantId));
export const POST = servicesRoute<Params>(({ db, user, params, body, key }) => createService(db, user, params.tenantId, body, key), true);
