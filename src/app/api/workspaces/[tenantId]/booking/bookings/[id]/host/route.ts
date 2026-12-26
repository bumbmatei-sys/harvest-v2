import { teamRoute } from "@/server/booking/route";
import { changeHost } from "@/server/booking/team";

export const runtime = "nodejs";
export const POST = teamRoute<{ tenantId: string; id: string }>(({ db, user, params, body }) => changeHost(db, user, params.tenantId, params.id, (body as { userId?: string } | undefined)?.userId ?? ""), { write: true });
