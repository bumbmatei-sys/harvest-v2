import { verifiedUser } from "@/server/http";
import { confirmBooking } from "@/server/booking/public";
import { visitorRoute } from "@/server/booking/route";

export const runtime = "nodejs";
export const POST = visitorRoute<{ handle: string }>(async ({ db, params, body, request }) => confirmBooking(db, params.handle, body, await verifiedUser(request)), { write: true });
