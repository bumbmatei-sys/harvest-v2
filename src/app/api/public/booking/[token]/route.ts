import { visitorRoute } from "@/server/booking/route";
import { manageBooking } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ token: string }>(({ db, params }) => manageBooking(db, params.token), { write: false });
