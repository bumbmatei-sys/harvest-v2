import { teamRoute } from "@/server/booking/route";
import { teamSlots } from "@/server/booking/team";

export const runtime = "nodejs";
export const GET = teamRoute<{ tenantId: string; id: string }>(({ db, user, params, query }) => teamSlots(db, user, params.tenantId, params.id, query), { write: false });
