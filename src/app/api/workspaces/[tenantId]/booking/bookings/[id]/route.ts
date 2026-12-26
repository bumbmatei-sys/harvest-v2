import { teamRoute } from "@/server/booking/route";
import { getBooking } from "@/server/booking/team";

export const runtime = "nodejs";
export const GET = teamRoute<{ tenantId: string; id: string }>(({ db, user, params }) => getBooking(db, user, params.tenantId, params.id), { write: false });
