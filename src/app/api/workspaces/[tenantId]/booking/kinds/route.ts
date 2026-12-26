import { teamRoute } from "@/server/booking/route";
import { createKind } from "@/server/booking/team";

export const runtime = "nodejs";
export const POST = teamRoute<{ tenantId: string }>(({ db, user, params, body }) => createKind(db, user, params.tenantId, body), { write: true });
