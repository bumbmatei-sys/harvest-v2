import { teamRoute } from "@/server/booking/route";
import { deleteKind, updateKind } from "@/server/booking/team";

export const runtime = "nodejs";
export const PATCH = teamRoute<{ tenantId: string; id: string }>(({ db, user, params, body }) => updateKind(db, user, params.tenantId, params.id, body), { write: true });
export const DELETE = teamRoute<{ tenantId: string; id: string }>(({ db, user, params }) => deleteKind(db, user, params.tenantId, params.id).then(() => ({ ok: true })), { write: true });
