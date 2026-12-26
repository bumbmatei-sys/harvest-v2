import { teamRoute } from "@/server/booking/route";
import { bookingOverview } from "@/server/booking/team";

export const runtime = "nodejs";
export const GET = teamRoute<{ tenantId: string }>(({ db, user, params }) => bookingOverview(db, user, params.tenantId), { write: false });
