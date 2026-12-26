import { sharedScope } from "./shared-scope";
import { blogPath } from "./blog";
import { publicLinkUrls } from "./connect-links";
import { publicFilePath } from "./files";
import { bioPath } from "./link-in-bio";
import { supportEmail } from "./support";
import { websiteAllows } from "./website-address";

export interface SiteAddressEnvironment {
  BETTER_AUTH_URL?: string;
  BETTER_AUTH_TRUSTED_ORIGINS?: string;
  MARKETING_ORIGIN?: string;
  LEGACY_ORIGINS?: string;
  AUTH_COOKIE_DOMAIN?: string;
  HARVEST_PRODUCTION_ORIGIN?: string;
  HARVEST_NEWSLETTER_ORIGIN?: string;
  NODE_ENV?: string;
}

const loopbackHosts = ["localhost", "127.0.0.1", "[::1]"];
function origin(value: string | undefined) {
  try {
    const url = new URL(value ?? "");
    if (url.href === `${url.origin}/` && (url.protocol === "https:" ||
        (url.protocol === "http:" && loopbackHosts.includes(url.hostname)))) return url.origin;
  } catch { /* Parsing errors can contain credentials. */ }
  throw new Error("SITE_ORIGIN_INVALID");
}

const syntheticNewsletterOrigin = "https://newsletter.example.test";
function newsletterAddress(value: string | undefined, app: string | undefined) {
  if (value) {
    const configured = origin(value);
    if (!configured.startsWith("https:")) throw new Error("NEWSLETTER_ORIGIN_INVALID");
    return configured;
  }
  // Delivery and preview rendering require HTTPS even in tests with a loopback app origin.
  return app?.startsWith("https:") ? app : syntheticNewsletterOrigin;
}

export function readSiteAddresses(env: SiteAddressEnvironment = process.env as SiteAddressEnvironment) {
  const app = origin(env.BETTER_AUTH_URL);
  const additionalTrusted = env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",").map(value => value.trim()).filter(Boolean) ?? [];
  if (additionalTrusted.some(item => item !== app)) throw new Error("AUTH_TRUSTED_ORIGINS_INVALID");
  const marketing = env.MARKETING_ORIGIN ? origin(env.MARKETING_ORIGIN) : app;
  const legacy = (env.LEGACY_ORIGINS ?? "").split(",").map(value => value.trim()).filter(Boolean).map(origin);
  if (legacy.includes(app) || legacy.includes(marketing)) throw new Error("LEGACY_ORIGIN_CONFLICT");

  const cookieDomain = env.AUTH_COOKIE_DOMAIN?.trim().toLowerCase().replace(/^\./, "") || undefined;
  if (cookieDomain) {
    const host = new URL(app).hostname;
    if (!/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(cookieDomain) ||
        (host !== cookieDomain && !host.endsWith(`.${cookieDomain}`)) || !app.startsWith("https:")) {
      throw new Error("AUTH_COOKIE_DOMAIN_INVALID");
    }
  }
  const newsletter = newsletterAddress(env.HARVEST_NEWSLETTER_ORIGIN, app);
  return { app, marketing, legacy, cookieDomain, newsletter, trustedOrigins: [app] };
}

export function readWorkerSiteAddresses(env: SiteAddressEnvironment, stage: string) {
  const addresses = readSiteAddresses(env);
  const production = origin(env.HARVEST_PRODUCTION_ORIGIN);
  const local = stage === "local";
  if (!production.startsWith("https:") || loopbackHosts.includes(new URL(production).hostname) ||
      local !== loopbackHosts.includes(new URL(addresses.app).hostname) ||
      (stage === "production") !== (addresses.app === production)) throw new Error("WORKER_ORIGIN_INVALID");
  return addresses;
}

export const siteAddressScope = sharedScope<ReturnType<typeof readSiteAddresses>>("site-addresses");
export const siteAddresses = () => siteAddressScope.getStore() ?? readSiteAddresses();
export const appOrigin = () => siteAddresses().app;
export const appOriginIfConfigured = () => { try { return appOrigin(); } catch { return undefined; } };
export const marketingOrigin = () => siteAddresses().marketing;
/** Base for relative page metadata (social previews, canonical links); otherwise Next falls back to localhost or the Vercel deployment address. */
export function metadataBase() {
  const app = appOriginIfConfigured();
  return app ? new URL(app) : undefined;
}

type Addresses = { app: string; marketing: string };
type HostRequest = Pick<Request, "url" | "headers">;

/** The separate website address, where public ministry pages also answer. Undefined while there is one address. */
export const websiteOrigin = (addresses: Addresses) => addresses.marketing === addresses.app ? undefined : addresses.marketing;

/** Judged by the Host header alone (never a forwarded one), without its case, a trailing dot or the default port. */
export function onWebsiteHost(request: HostRequest, addresses: Addresses) {
  const website = websiteOrigin(addresses);
  if (!website) return false;
  const url = new URL(website), port = url.protocol === "https:" ? ":443" : ":80";
  const given = request.headers.get("host") ?? new URL(request.url).host;
  return given.toLowerCase().replace(new RegExp(`${port}$`), "").replace(/\.(?=:\d+$|$)/, "") === url.host;
}

/** `onWebsiteHost` with the configured addresses; false while there is no separate website address. */
export function onConfiguredWebsite(request: HostRequest) {
  if (!siteAddressScope.getStore() && !process.env.MARKETING_ORIGIN?.trim()) return false;
  return Boolean(appOriginIfConfigured()) && onWebsiteHost(request, siteAddresses());
}

/** The only address a visitor's write may come from: the one it was sent to. */
export const visitorOrigin = (request: HostRequest, addresses: Addresses) => onWebsiteHost(request, addresses) ? addresses.marketing : addresses.app;

/** What a link from a public page to the signed-in app starts with: the app address while the pages also answer elsewhere, else nothing. */
export const publicAppBase = () => appOriginIfConfigured() && websiteOrigin(siteAddresses()) ? siteAddresses().app : "";

/**
 * Optional address settings in a Worker deploy file (cloudflare/staging.json, cloudflare/production.json), named
 * `<prefix>_MARKETING_ORIGIN`, `<prefix>_LEGACY_ORIGINS`, `<prefix>_AUTH_COOKIE_DOMAIN` and `<prefix>_SUPPORT_EMAIL`. Empty or missing values
 * are left out, so the app keeps today's defaults. The result is checked with the same rules the app applies at runtime.
 */
export function deploySiteAddressVars(settings: Record<string, unknown>, prefix: string, app: string,
  refuse: (host: string, kind: "origin" | "cookie") => boolean = () => false) {
  const vars: Pick<SiteAddressEnvironment, "MARKETING_ORIGIN" | "LEGACY_ORIGINS" | "AUTH_COOKIE_DOMAIN"> = {};
  for (const name of ["MARKETING_ORIGIN", "LEGACY_ORIGINS", "AUTH_COOKIE_DOMAIN"] as const) {
    const value = settings[`${prefix}_${name}`];
    if (value === undefined || value === "") continue;
    if (typeof value !== "string" || !value.trim()) throw new Error("SITE_ADDRESS_SETTING_INVALID", { cause: `${prefix}_${name}` });
    vars[name] = value.trim();
  }
  let addresses: ReturnType<typeof readSiteAddresses>;
  try { addresses = readSiteAddresses({ BETTER_AUTH_URL: app, ...vars }); } catch {
    throw new Error("SITE_ADDRESS_SETTINGS_INVALID", { cause: prefix });
  }
  const origins = [...(vars.MARKETING_ORIGIN ? [addresses.marketing] : []), ...addresses.legacy];
  if (origins.some(value => refuse(new URL(value).hostname, "origin")) ||
      (addresses.cookieDomain && refuse(addresses.cookieDomain, "cookie"))) {
    throw new Error("SITE_ADDRESS_SETTINGS_REFUSED", { cause: prefix });
  }
  const support = settings[`${prefix}_SUPPORT_EMAIL`];
  if (support === undefined || support === "") return vars;
  const address = typeof support === "string" ? supportEmail({ SUPPORT_EMAIL: support }) : null;
  if (!address) throw new Error("SITE_ADDRESS_SETTINGS_INVALID", { cause: `${prefix}_SUPPORT_EMAIL` });
  return { ...vars, SUPPORT_EMAIL: address };
}

export function newsletterOrigin() {
  const env = process.env as SiteAddressEnvironment;
  const scoped = siteAddressScope.getStore();
  if (scoped) return scoped.newsletter;
  const app = env.NODE_ENV === "production" ? appOrigin() : appOriginIfConfigured();
  return newsletterAddress(env.HARVEST_NEWSLETTER_ORIGIN, app);
}

export function appLink(path: string, query?: Record<string, string>) {
  const app = appOrigin();
  const url = new URL(path, app);
  if (!path.startsWith("/") || url.origin !== app) throw new Error("APP_LINK_PATH_INVALID");
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.href;
}

const segment = encodeURIComponent;
export const signInLink = (returnTo?: string) => appLink("/sign-in", returnTo ? { next: returnTo } : undefined);
export const campaignInvitationLink = (token: string) => appLink(`/campaign-invitations/${segment(token)}`);
/** The ministry invitation page. The token stays in the fragment: browsers never send it to the server, a log or a Referer. */
export const workspaceInvitationLink = (token: string) => `${appLink("/invitations/accept")}#${new URLSearchParams({ token })}`;
export const servingLink = (token: string) => `${appLink("/account/serving")}#${new URLSearchParams({ invitation: token })}`;
export const connectClaimLink = (token: string) => `${appLink("/connect/claim")}#${new URLSearchParams({ token })}`;
export const connectLinks = (link: Parameters<typeof publicLinkUrls>[1]) => publicLinkUrls(appOrigin(), link);
export const blogLink = (handle: string, slug?: string) => appLink(blogPath(handle, slug));
export const blogRssLink = (handle: string) => appLink(`${blogPath(handle)}/rss.xml`);
export const blogImageLink = (handle: string, id: string) => appLink(`${blogPath(handle)}/images/${segment(id)}`);
export { bioPath };
export const bioLink = (handle: string) => new URL(bioPath(handle), marketingOrigin()).href;
/** The address a creator page or a catalogue item is shared at. With no configured app address (a local run) the path alone is returned, so a screen still has something to show. */
const shareable = (path: string) => (appOriginIfConfigured() ? appLink(path) : path);
/** The Serving page a leader passes on while invitation mail is off. It carries no token. */
export const servingPageLink = () => shareable("/account/serving");
export const creatorLink = (tenant: string) => shareable(`/creators/${segment(tenant)}`);
export const authorLink = (tenant: string, author: string) => shareable(`/creators/${segment(tenant)}/authors/${segment(author)}`);
export const catalogLink = (kind: "course" | "download", slug: string) => shareable(`/${kind === "course" ? "courses" : "products"}/${segment(slug)}`);
export const giveLink = (slug: string) => appLink(`/give/${segment(slug)}`);
export const giveCoverLink = (slug: string) => appLink(`/give/${segment(slug)}/cover`);
export const communityLink = (slug: string) => appLink(`/communities/${segment(slug)}`);
/** The community page address members copy from its menu (Harvest Mobile M20); the path alone on a local run with no configured app address. */
export const communityShareLink = (slug: string) => shareable(`/communities/${segment(slug)}`);
export function communityUnsubscribeLinks(token: string, base = appOrigin()) {
  const form = new URL("/communities/unsubscribe", base);
  form.hash = new URLSearchParams({ token }).toString();
  const oneClick = new URL("/api/communities/unsubscribe", base);
  oneClick.searchParams.set("token", token);
  return { form: form.href, oneClick: oneClick.href };
}
export const communityPostLink = (slug: string, post: string) => appLink(`/communities/${segment(slug)}/posts/${segment(post)}`);
export const communityInviteLink = (slug: string, token: string) => appLink(`/communities/${segment(slug)}`, { invite: token });
export const eventCalendarLink = (tenant: string, event: string) =>
  appLink(`/api/workspaces/${segment(tenant)}/events/${segment(event)}/calendar`);
export const connectExportLink = (tenant: string, campaign: string, link: string, format?: string) =>
  appLink(`/api/workspaces/${segment(tenant)}/campaigns/${segment(campaign)}/connect/links/${segment(link)}/export`, format ? { format } : undefined);
export const newsletterSignupLink = (slug: string) => appLink(`/subscribe/${segment(slug)}`);
export const newsletterFileLink = (tenant: string, file: string) => new URL(publicFilePath(tenant, file), newsletterOrigin()).href;
export const newsletterUnavailableLink = () => new URL("/newsletter/link", appOriginIfConfigured() ?? newsletterOrigin()).href;
export function newsletterUnsubscribeLink(token: string) {
  const url = new URL("/api/newsletter/unsubscribe", newsletterOrigin());
  url.searchParams.set("token", token);
  return url;
}

const callbackPath = /^\/api\/(?:auth|integrations|newsletter\/callback|files\/transfer)(?:\/|$)/;
const oneClickPath = /^\/api\/(?:newsletter|communities)\/unsubscribe\/?$/;
export function acceptsLegacyCallback(request: Pick<Request, "url" | "method">, addresses: ReturnType<typeof readSiteAddresses>) {
  const url = new URL(request.url);
  return addresses.legacy.includes(url.origin) &&
    (callbackPath.test(url.pathname) || (request.method === "POST" && oneClickPath.test(url.pathname)));
}

/** The host allow-list: a request is served on the app origin, on the website address only for a public ministry page (website-address.ts), or on an old origin only for a registered callback or a one-click POST. Old-origin pages get `legacyRedirect` first; every other host is refused. */
export function servesRequestOrigin(request: Pick<Request, "url" | "method">, addresses: ReturnType<typeof readSiteAddresses>) {
  const url = new URL(request.url);
  if (url.origin === addresses.app) return true;
  return (url.origin === websiteOrigin(addresses) && websiteAllows(request.method, url.pathname)) || acceptsLegacyCallback(request, addresses);
}

export function legacyRedirect(request: Pick<Request, "url" | "method">, addresses?: ReturnType<typeof readSiteAddresses>) {
  if (request.method !== "GET" && request.method !== "HEAD") return;
  const original = new URL(request.url);
  // Auth callbacks and external integrations must keep their registered origin. Signed storage grants stay on their issuing host.
  if (callbackPath.test(original.pathname)) return;
  const configured = addresses ?? (process.env.LEGACY_ORIGINS?.trim() ? siteAddresses() : undefined);
  if (!configured) return;
  if (!configured.legacy.includes(original.origin)) return;
  const target = new URL(configured.app);
  target.pathname = original.pathname;
  target.search = original.search;
  return Response.redirect(target, 301);
}
