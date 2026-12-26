import { teamRoute } from "@/server/booking/route";
import { cancelBooking } from "@/server/booking/team";

export const runtime = "nodejs";
export const POST = teamRoute<{ tenantId: string; id: string }>(({ db, user, params }) => cancelBooking(db, user, params.tenantId, params.id), { write: true });
