import { visitorRoute } from "@/server/booking/route";
import { bookingClosed, bookingOffer } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ handle: string }>(async ({ db, params }) => await bookingClosed(db, params.handle)
  ? Response.json({ error: "closed" }, { status: 409, headers: { "Cache-Control": "private, no-store" } }) : bookingOffer(db, params.handle), { write: false });
