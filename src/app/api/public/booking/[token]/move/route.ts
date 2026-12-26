import { visitorRoute } from "@/server/booking/route";
import { moveByLink } from "@/server/booking/public";

export const runtime = "nodejs";
export const POST = visitorRoute<{ token: string }>(({ db, params, body }) => moveByLink(db, params.token, body), { write: true });
