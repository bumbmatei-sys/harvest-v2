import { bioRoute } from "@/server/link-in-bio-route";
import { setBioVisibility } from "@/server/link-in-bio";

export const runtime = "nodejs";
type Params = { tenantId: string };
export const PUT = bioRoute<Params>(({ db, user, params, body }) => setBioVisibility(db, user, params.tenantId, body), true);
