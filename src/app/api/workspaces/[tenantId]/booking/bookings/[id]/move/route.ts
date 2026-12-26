import { teamRoute } from "@/server/booking/route";
import { moveBooking } from "@/server/booking/team";

export const runtime = "nodejs";
export const POST = teamRoute<{ tenantId: string; id: string }>(({ db, user, params, body }) => moveBooking(db, user, params.tenantId, params.id, body), { write: true });
