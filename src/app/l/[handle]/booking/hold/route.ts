import { visitorRoute } from "@/server/booking/route";
import { holdBooking } from "@/server/booking/public";

export const runtime = "nodejs";
export const POST = visitorRoute<{ handle: string }>(async ({ db, params, body, visitor, user }) => holdBooking(db, params.handle, body, visitor, await user()), { write: true });
