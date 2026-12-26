import { createHash, createHmac } from "node:crypto";
import { getIPFromHeader } from "@better-auth/core/utils/ip";

/**
 * Rate-limit identity of a visitor: the client address from the configuration sign-in uses (AUTH_IP_ADDRESS_HEADERS, default x-forwarded-for; AUTH_TRUSTED_PROXIES),
 * keyed-hashed so no raw address is stored or logged, and it lives in a one-minute counter only. A key derived from the server secret serves clicks, which do not need the
 * synthetic message key. No usable address means no key (and no counting).
 */
export function bioVisitorKey(request: Pick<Request, "headers">, env: Record<string, string | undefined> = process.env) {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) return null;
  const key = createHash("sha256").update(`link-in-bio-visitor:${secret}`).digest();
  const list = (value?: string) => value?.split(",").map((item) => item.trim()).filter(Boolean) ?? [];
  const configured = list(env.AUTH_IP_ADDRESS_HEADERS);
  const options = { ipAddressHeaders: configured.length ? configured : ["x-forwarded-for"], trustedProxies: list(env.AUTH_TRUSTED_PROXIES) };
  for (const header of options.ipAddressHeaders) {
    const value = request.headers.get(header);
    const address = value && getIPFromHeader(value, options);
    if (address) return createHmac("sha256", key).update(`bio-visitor:${address}`).digest("hex");
  }
  return null;
}

/**
 * A browser document navigation, excluding prefetches and crawlers. The built app's service worker (public/sw.js) refetches every navigation, and the
 * browser then sends the destination as "empty": that is still a visit. Only a relayed navigation has that pair; the page's own fetches are not navigations.
 */
export function bioViewVisitor(headers: Headers, env?: Record<string, string | undefined>) {
  if (headers.get("sec-fetch-mode") !== "navigate" || !["document", "empty"].includes(headers.get("sec-fetch-dest") ?? "")) return null;
  if (/prefetch|prerender/i.test([headers.get("purpose"), headers.get("sec-purpose")].join(" "))) return null;
  if (/bot|crawler|spider|slurp|preview|headless/i.test(headers.get("user-agent") ?? "")) return null;
  return bioVisitorKey({ headers }, env);
}
