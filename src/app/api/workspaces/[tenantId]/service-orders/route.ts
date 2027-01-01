import { saveServiceOrder } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
export const POST = servicesRoute<{ tenantId: string }>(({ db, user, params, body, key }) => saveServiceOrder(db, user, params.tenantId, body, key), true);
