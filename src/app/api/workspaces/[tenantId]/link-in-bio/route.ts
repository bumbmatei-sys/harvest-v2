import { bioRoute } from "@/server/link-in-bio-route";
import { getBioPage, saveBioDraft } from "@/server/link-in-bio";
import { marketingOrigin } from "@/lib/site-address";

export const runtime = "nodejs";
type Params = { tenantId: string };
// A missing origin configuration (a test environment) leaves the origin empty: the screen then shows the path only, and the read still answers.
const publicOrigin = () => { try { return marketingOrigin(); } catch { return ""; } };
// The owner read also names the public origin, so the Settings screen can show and copy the full /@handle address without reading the browser's own origin.
export const GET = bioRoute<Params>(async ({ db, user, params }) => ({ ...(await getBioPage(db, user, params.tenantId)), publicOrigin: publicOrigin() }), false);
export const PUT = bioRoute<Params>(({ db, user, params, body }) => saveBioDraft(db, user, params.tenantId, body), true);
