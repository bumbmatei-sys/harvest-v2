import { discoverResponse } from "@/server/discover/http";
import { searchDiscover } from "@/server/discover/public";
import { discoverScope } from "@/server/public-read-limit";

export const runtime = "nodejs";
// Public, sanitized, hard-off, throttled per visitor (the Discover or the Discover search budget). Unified search across communities, courses and products.
// Saved listings require a session. A signed-in price sort can use a viewer currency.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams, saved = params.get("saved") === "1";
  const sort = params.get("sort");
  const needsViewerCurrency = (sort === "price_asc" || sort === "price_desc") && !params.has("currency");
  const session = saved || (needsViewerCurrency ? "optional" : false);
  return discoverResponse(request, { write: false, session, throttle: discoverScope(params) }, (db, user, deps) => searchDiscover(db, params, deps, user || null));
}
