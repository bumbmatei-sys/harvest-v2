import { teamRoute } from "@/server/booking/route";
import { listBookings } from "@/server/booking/team";

export const runtime = "nodejs";
import type { BookingTab } from "@/lib/booking";
export const GET = teamRoute<{ tenantId: string }>(({ db, user, params, query }) => listBookings(db, user, params.tenantId, (query.tab ?? "coming") as BookingTab), { write: false });
