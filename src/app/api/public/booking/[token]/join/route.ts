import { visitorRoute } from "@/server/booking/route";
import { bookingJoin } from "@/server/booking/public";

export const runtime = "nodejs";
// GET names the site; only the person's own press (POST) leads to the link, which is never in a page.
export const GET = visitorRoute<{ token: string }>(async ({ db, params }) => ({ site: (await bookingJoin(db, params.token)).site }), { write: false });
export const POST = visitorRoute<{ token: string }>(async ({ db, params }) => new Response(null, { status: 303, headers: { Location: (await bookingJoin(db, params.token)).url, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } }), { write: true });
