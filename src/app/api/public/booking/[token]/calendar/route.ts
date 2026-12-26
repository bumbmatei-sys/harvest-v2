import { visitorRoute } from "@/server/booking/route";
import { bookingCalendar } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ token: string }>(async ({ db, params }) => new Response(await bookingCalendar(db, params.token), { headers: {
  "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="meeting.ics"', "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } }), { write: false });
