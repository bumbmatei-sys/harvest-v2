import { message } from "../i18n/messages";
import { appOriginIfConfigured } from "./site-address";

// These routes authenticate by provider signature or a scoped capability. Auth applies
// its own Origin check after the endpoint allowlist, and the QA shortcut uses a secret.
const delegatedPostPaths = [
  /^\/api\/auth\//,
  /^\/api\/integrations\/(?:social\/|ads\/)?webhook\/[^/]+\/?$/,
  /^\/api\/(?:payments\/stripe\/connect-webhook|newsletter\/(?:callback|unsubscribe)|communities\/(?:unsubscribe|email-feedback)|qa\/sign-in)\/?$/,
  // The virus scanner's answer: no browser and no session, an HMAC over the exact body.
  /^\/api\/files\/scan-answer\/?$/,
];
const mutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function requiresApiMutationOrigin(method: string, pathname: string) {
  return pathname.startsWith("/api/") && mutationMethods.has(method) &&
    !(method === "POST" && delegatedPostPaths.some((path) => path.test(pathname)));
}

export function apiMutationOriginError(request: Request, pathname: string, configuredOrigin?: string) {
  if (!requiresApiMutationOrigin(request.method, pathname)) return;
  const expected = configuredOrigin ?? appOriginIfConfigured();
  if (!expected || request.headers.get("origin") !== expected) {
    return Response.json({ error: message("Errors.requestOriginDenied") }, {
      status: 403, headers: { "Cache-Control": "private, no-store" },
    });
  }
}
