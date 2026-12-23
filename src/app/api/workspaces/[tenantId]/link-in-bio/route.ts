import { bioRoute } from "@/server/link-in-bio-route";
import { getBioPage, peekBioHandle, saveBioDraft } from "@/server/link-in-bio";
import { marketingOrigin } from "@/lib/site-address";

export const runtime = "nodejs";
type Params = { tenantId: string };
// A missing origin configuration (a test environment) leaves the origin empty: the screen then shows the path only, and the read still answers.
const publicOrigin = () => { try { return marketingOrigin(); } catch { return ""; } };
// The owner read also names the public origin, so the Settings screen can show and copy the full /@handle address without reading the browser's own origin.
// `?peek=1` answers only the handle and creates nothing; the owner read itself creates the page the first time the editor is opened.
export const GET = bioRoute<Params>(async ({ db, user, params, request }) => new URL(request.url).searchParams.get("peek") === "1"
  ? peekBioHandle(db, user, params.tenantId) : { ...(await getBioPage(db, user, params.tenantId)), publicOrigin: publicOrigin() }, false);
export const PUT = bioRoute<Params>(async ({ db, user, params, body }) => ({ ...(await saveBioDraft(db, user, params.tenantId, body)), publicOrigin: publicOrigin() }), true);
