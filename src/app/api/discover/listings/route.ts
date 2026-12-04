import { discoverResponse } from "@/server/discover/http";
import { searchDiscover } from "@/server/discover/public";

export const runtime = "nodejs";
// Public, sanitized, hard-off, throttled per visitor (shared Discover budget). Unified search across communities, courses and products.
// "Saved only" (saved=1) is the one signed-in view: it needs a session and lists only the caller's own saves.
export function GET(request: Request) {
  const params = new URL(request.url).searchParams, saved = params.get("saved") === "1";
  return discoverResponse(request, { write: false, session: saved, throttle: "discover" }, (db, user, deps) => searchDiscover(db, params, deps, saved ? user : null));
}
