import { deleteServiceOrder } from "@/server/services";
import { servicesRoute } from "@/server/services-route";

export const runtime = "nodejs";
export const DELETE = servicesRoute<{ tenantId: string; orderId: string }>(({ db, user, params }) => deleteServiceOrder(db, user, params.tenantId, params.orderId), true);
