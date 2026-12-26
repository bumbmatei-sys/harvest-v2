import { visitorRoute } from "@/server/booking/route";
import { cancelByLink } from "@/server/booking/public";

export const runtime = "nodejs";
export const POST = visitorRoute<{ token: string }>(({ db, params }) => cancelByLink(db, params.token), { write: true });
