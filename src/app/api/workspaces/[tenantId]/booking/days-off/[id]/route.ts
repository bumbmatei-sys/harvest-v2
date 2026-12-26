import { teamRoute } from "@/server/booking/route";
import { removeDaysOff } from "@/server/booking/team";

export const runtime = "nodejs";
export const DELETE = teamRoute<{ tenantId: string; id: string }>(({ db, user, params }) => removeDaysOff(db, user, params.tenantId, params.id).then(() => ({ ok: true })), { write: true });
