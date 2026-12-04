import { discoverBody, discoverResponse } from "@/server/discover/http";
import { setDiscoverSave } from "@/server/discover/saves";

export const runtime = "nodejs";
// Save and unsave a listing (0190). Signed in, same-origin only, and on the shared per-visitor Discover budget; the body is { type, id }.
export function POST(request: Request) {
  return discoverResponse(request, { write: true, session: true, throttle: "discover" }, async (db, user, deps) => setDiscoverSave(db, user, await discoverBody(request), true, deps));
}
export function DELETE(request: Request) {
  return discoverResponse(request, { write: true, session: true, throttle: "discover" }, async (db, user, deps) => setDiscoverSave(db, user, await discoverBody(request), false, deps));
}
