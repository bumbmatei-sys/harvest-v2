import { visitorRoute } from "@/server/booking/route";
import { manageSlots } from "@/server/booking/public";

export const runtime = "nodejs";
export const GET = visitorRoute<{ token: string }>(({ db, params, query }) => manageSlots(db, params.token, query), { write: false });
