import { teamRoute } from "@/server/booking/route";
import { saveMySettings } from "@/server/booking/team";

export const runtime = "nodejs";
export const PUT = teamRoute<{ tenantId: string }>(({ db, user, params, body }) => saveMySettings(db, user, params.tenantId, body), { write: true });
