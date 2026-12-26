import { visitorRoute } from "@/server/booking/route";
import { bookingSlots } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ handle: string }>(({ db, params, query }) => bookingSlots(db, params.handle, query), { write: false });
