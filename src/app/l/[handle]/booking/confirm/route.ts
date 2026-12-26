import { confirmBooking } from "@/server/booking/public";
import { visitorRoute } from "@/server/booking/route";

export const runtime = "nodejs";
export const POST = visitorRoute<{ handle: string }>(({ db, params, body }) => confirmBooking(db, params.handle, body), { write: true });
