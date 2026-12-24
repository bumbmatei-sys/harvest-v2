import { shareService } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
export const POST = servicesRoute<{ tenantId: string; serviceId: string }>(({ db, user, params, body }) => shareService(db, user, params.tenantId, params.serviceId, body), true);
