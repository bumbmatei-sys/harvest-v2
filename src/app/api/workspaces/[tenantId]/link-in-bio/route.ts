import { bioRoute } from "@/server/link-in-bio-route";
import { getBioPage, peekBioHandle, saveBioDraft } from "@/server/link-in-bio";
import { editorFacts } from "@/server/link-in-bio-facts";
import { marketingOrigin } from "@/lib/site-address";

export const runtime = "nodejs";
type Params = { tenantId: string };
// A missing origin configuration (a test environment) leaves the origin empty: the screen then shows the path only, and the read still answers.
const publicOrigin = () => { try { return marketingOrigin(); } catch { return ""; } };
// The owner read also names the public origin, so the Settings screen can show and copy the full /@handle address without reading the browser's own origin.
// `?peek=1` answers only the handle and creates nothing; the owner read itself creates the page the first time the editor is opened.
// `?facts=1` answers what the editor takes from Settings, to whoever may edit the page.
export const GET = bioRoute<Params>(async ({ db, user, params, request }) => {
  const query = new URL(request.url).searchParams;
  if (query.get("peek") === "1") return peekBioHandle(db, user, params.tenantId);
  const page = await getBioPage(db, user, params.tenantId);
  return query.get("facts") === "1" ? editorFacts(db, user, params.tenantId, page.status) : { ...page, publicOrigin: publicOrigin() };
}, false);
export const PUT = bioRoute<Params>(async ({ db, user, params, body }) => ({ ...(await saveBioDraft(db, user, params.tenantId, body)), publicOrigin: publicOrigin() }), true);
