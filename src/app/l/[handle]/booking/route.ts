import { visitorRoute } from "@/server/booking/route";
import { bookingOffer } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ handle: string }>(({ db, params }) => bookingOffer(db, params.handle), { write: false });
