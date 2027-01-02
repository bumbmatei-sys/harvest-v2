import { buildHeader, thisBuild } from "@/lib/new-version";
import { apiDenialRoute, apiDenialRouteHeader } from "@/lib/api-denial-route";
import { apiMutationOriginError } from "@/lib/api-mutation-origin";
import { capRequestBody, hasCappedBody } from "@/lib/request-caps";
import { legacyRedirect, onConfiguredWebsite } from "@/lib/site-address";
import { websiteAllows } from "@/lib/website-address";
import { NextResponse, type NextRequest } from "next/server";

// The front door: who may ask what, and how much they may send. A write is answered after its body has arrived within the cap (lib/request-caps.ts).
export function proxy(request: NextRequest) {
  const answer = route(request);
  // Refused, redirected or without a body: answered at once. The route gets its own copy of the body, so only the refusal matters here.
  if (answer.headers.get("x-middleware-next") !== "1" || !hasCappedBody(request)) return answer;
  return capRequestBody(request).then((result) => result instanceof Request ? answer : result);
}

// A path hint for server-rendered appearance only. Domain services still verify membership.
function route(request: NextRequest) {
  const legacy = legacyRedirect(request);
  if (legacy) return legacy;
  const headers = new Headers(request.headers);
  // The website address: public pages only, and everyone there is signed out (no cookie is read).
  headers.delete("x-harvest-website");
  if (onConfiguredWebsite(request)) {
    if (!websiteAllows(request.method, new URL(request.url).pathname)) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    headers.delete("cookie");
    headers.delete("authorization");
    headers.set("x-harvest-website", "1");
  }
  headers.delete("x-harvest-workspace");
  // Which screen was asked for, so a page that finds the session gone can send the person back to it after sign-in (server/page-session.ts).
  const asked = new URLSearchParams(request.nextUrl.search);
  asked.delete("_rsc");
  headers.set("x-harvest-path", `${request.nextUrl.pathname}${asked.size ? `?${asked}` : ""}`);
  headers.delete(apiDenialRouteHeader);
  const denialRoute = apiDenialRoute(request.nextUrl.pathname);
  const originError = apiMutationOriginError(request, request.nextUrl.pathname);
  if (originError) {
    console.warn({ route: denialRoute ?? "/api/:route", reason: "origin_denied" });
    return originError;
  }
  if (denialRoute) headers.set(apiDenialRouteHeader, denialRoute);
  const candidate = request.nextUrl.pathname.match(/^\/workspaces\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  if (candidate) headers.set("x-harvest-workspace", candidate);
  const path = request.nextUrl.pathname;
  const old = /^\/l\/([a-z0-9-]+)(\/.*)?$/.exec(path);
  if (old) {
    const target = request.nextUrl.clone();
    target.pathname = `/@${old[1]}${old[2] ?? ""}`;
    return NextResponse.redirect(target, 301);
  }
  const response = NextResponse.next({ request: { headers } });
  // Which build answered: an open page of an older one keeps its typed words (components/new-version.tsx).
  if (path.startsWith("/api/")) response.headers.set(buildHeader, thisBuild);
  if (path.startsWith("/@") || path.startsWith("/creators/") || /^\/(?:c|s|f|subscribe|give|booking)\//.test(request.nextUrl.pathname) || /^\/(?:connect|account|newsletter\/confirm|newsletter\/link|newsletter\/unsubscribe|communities\/unsubscribe|invitations\/accept)(?:\/|$)/.test(request.nextUrl.pathname)) { response.headers.set("Cache-Control", "private, no-store"); response.headers.set("Referrer-Policy", "no-referrer"); }
  return response;
}
// Public pages and API reads also need legacy-origin redirects. The redirect helper handles the callback exceptions.
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
