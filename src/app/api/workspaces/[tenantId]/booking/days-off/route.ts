import { teamRoute } from "@/server/booking/route";
import { addDaysOff } from "@/server/booking/team";

export const runtime = "nodejs";
export const POST = teamRoute<{ tenantId: string }>(({ db, user, params, body }) => addDaysOff(db, user, params.tenantId, body), { write: true });
