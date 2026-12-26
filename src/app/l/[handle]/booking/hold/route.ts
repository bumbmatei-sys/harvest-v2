import { visitorRoute } from "@/server/booking/route";
import { bookingClosed, holdBooking } from "@/server/booking/public";

export const runtime = "nodejs";
export const POST = visitorRoute<{ handle: string }>(async ({ db, params, body, visitor, user }) => await bookingClosed(db, params.handle, (body as { proof?: unknown } | undefined)?.proof)
  ? Response.json({ error: "closed" }, { status: 409, headers: { "Cache-Control": "private, no-store" } }) : holdBooking(db, params.handle, body, visitor, await user()), { write: true });
