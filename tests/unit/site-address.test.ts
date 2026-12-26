import { readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptsLegacyCallback, appLink, appOrigin, bioLink, bioPath, blogImageLink, blogLink, blogRssLink, campaignInvitationLink,
  communityInviteLink, communityLink, communityPostLink, communityUnsubscribeLinks, connectClaimLink, connectExportLink, connectLinks, deploySiteAddressVars,
  eventCalendarLink, giveCoverLink, giveLink, legacyRedirect, marketingOrigin, metadataBase, newsletterFileLink, newsletterSignupLink,
  newsletterUnavailableLink, newsletterUnsubscribeLink, readSiteAddresses, readWorkerSiteAddresses, servesRequestOrigin, signInLink,
} from "../../src/lib/site-address";

const app = "https://app.example.invalid";
const legacy = "https://old.example.invalid";
beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_URL", app);
  vi.stubEnv("MARKETING_ORIGIN", undefined);
  vi.stubEnv("LEGACY_ORIGINS", undefined);
  vi.stubEnv("HARVEST_NEWSLETTER_ORIGIN", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("configures marketing and keeps authentication on the app origin", () => {
  expect(appOrigin()).toBe(app);
  expect(readSiteAddresses({ BETTER_AUTH_URL: app, BETTER_AUTH_TRUSTED_ORIGINS: ` ${app}, ${app} , ` }).trustedOrigins).toEqual([app]);
  expect(marketingOrigin()).toBe(app);
  const settings = readSiteAddresses({ BETTER_AUTH_URL: app, MARKETING_ORIGIN: "https://www.example.invalid" });
  expect(settings).toMatchObject({ marketing: "https://www.example.invalid", trustedOrigins: [app], cookieDomain: undefined });
  expect(readSiteAddresses({ BETTER_AUTH_URL: app, AUTH_COOKIE_DOMAIN: ".example.invalid" }).cookieDomain).toBe("example.invalid");
  expect(() => readSiteAddresses({ BETTER_AUTH_URL: app, AUTH_COOKIE_DOMAIN: "elsewhere.invalid" })).toThrow();
  expect(() => readSiteAddresses({ BETTER_AUTH_URL: app, LEGACY_ORIGINS: app })).toThrow();
  expect(() => appLink("//elsewhere.invalid/path")).toThrow();
  expect(() => readSiteAddresses({ BETTER_AUTH_URL: app, BETTER_AUTH_TRUSTED_ORIGINS: "https://marketing.example.invalid" })).toThrow();
});

const builders: [() => string, string][] = [
  [() => signInLink("/account"), "/sign-in?next=%2Faccount"],
  [() => campaignInvitationLink("synthetic"), "/campaign-invitations/synthetic"],
  [() => connectClaimLink("synthetic"), "/connect/claim#token=synthetic"],
  [() => connectLinks({ publicCode: "CODE", shortCode: "ABCD1234" }).qr, "/c/CODE"],
  [() => blogLink("news"), "/blog/news"],
  [() => blogLink("news", "first"), "/blog/news/first"],
  [() => blogRssLink("news"), "/blog/news/rss.xml"],
  [() => blogImageLink("news", "image"), "/blog/news/images/image"],
  [() => bioLink("hello"), "/@hello"],
  [() => giveLink("fund"), "/give/fund"],
  [() => giveCoverLink("fund"), "/give/fund/cover"],
  [() => communityLink("members"), "/communities/members"],
  [() => communityPostLink("members", "example"), "/communities/members/posts/example"],
  [() => communityInviteLink("members", "synthetic"), "/communities/members?invite=synthetic"],
  [() => communityUnsubscribeLinks("synthetic").form, "/communities/unsubscribe#token=synthetic"],
  [() => communityUnsubscribeLinks("synthetic").oneClick, "/api/communities/unsubscribe?token=synthetic"],
  [() => newsletterUnavailableLink(), "/newsletter/link"],
  [() => newsletterSignupLink("signup"), "/subscribe/signup"],
  [() => newsletterUnsubscribeLink("synthetic").href, "/api/newsletter/unsubscribe?token=synthetic"],
  [() => newsletterFileLink("00000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"), "/api/files/public/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002"],
  [() => eventCalendarLink("tenant", "event"), "/api/workspaces/tenant/events/event/calendar"],
  [() => connectExportLink("tenant", "campaign", "link", "pdf"), "/api/workspaces/tenant/campaigns/campaign/connect/links/link/export?format=pdf"],
  [() => metadataBase()!.href, "/"],
];
it.each(builders)("generates %s on the app address", (build, path) => {
  expect(build()).toBe(app + path);
});

it("moves every generated address when the one app setting changes", () => {
  const moved = "https://app.new-name.example.invalid";
  vi.stubEnv("BETTER_AUTH_URL", moved);
  for (const [build, path] of builders) expect(build()).toBe(moved + path);
  expect(readSiteAddresses()).toMatchObject({ app: moved, marketing: moved, trustedOrigins: [moved], newsletter: moved });
});

it("leaves page metadata relative when no address is configured", () => {
  vi.stubEnv("BETTER_AUTH_URL", undefined);
  expect(metadataBase()).toBeUndefined();
});

it("reads optional deploy-file address settings with the runtime rules", () => {
  const base = { CF_WORKER: "ignored" };
  expect(deploySiteAddressVars(base, "CF", app)).toEqual({});
  expect(deploySiteAddressVars({ CF_MARKETING_ORIGIN: "", CF_LEGACY_ORIGINS: "", CF_AUTH_COOKIE_DOMAIN: "" }, "CF", app)).toEqual({});
  expect(deploySiteAddressVars({
    CF_MARKETING_ORIGIN: " https://example.invalid ", CF_LEGACY_ORIGINS: `${legacy},https://older.example.invalid`, CF_AUTH_COOKIE_DOMAIN: "example.invalid",
  }, "CF", app)).toEqual({ MARKETING_ORIGIN: "https://example.invalid", LEGACY_ORIGINS: `${legacy},https://older.example.invalid`, AUTH_COOKIE_DOMAIN: "example.invalid" });
  for (const bad of [
    { CF_MARKETING_ORIGIN: "https://example.invalid/path" }, { CF_MARKETING_ORIGIN: "http://example.invalid" },
    { CF_LEGACY_ORIGINS: app }, { CF_AUTH_COOKIE_DOMAIN: "elsewhere.invalid" }, { CF_AUTH_COOKIE_DOMAIN: "   " }, { CF_LEGACY_ORIGINS: 1 },
  ]) expect(() => deploySiteAddressVars(bad, "CF", app)).toThrow(/^SITE_ADDRESS_SETTINGS?_INVALID$/);
  const refuse = (host: string, kind: string) => kind === "cookie" ? host === "example.invalid" : host.startsWith("old.");
  expect(() => deploySiteAddressVars({ CF_LEGACY_ORIGINS: legacy }, "CF", app, refuse)).toThrow("SITE_ADDRESS_SETTINGS_REFUSED");
  expect(() => deploySiteAddressVars({ CF_AUTH_COOKIE_DOMAIN: ".example.invalid" }, "CF", app, refuse)).toThrow("SITE_ADDRESS_SETTINGS_REFUSED");
  expect(deploySiteAddressVars({ CF_MARKETING_ORIGIN: "https://www.example.invalid" }, "CF", app, refuse)).toEqual({ MARKETING_ORIGIN: "https://www.example.invalid" });
});

it("keeps synthetic newsletter rendering on HTTPS when the app runs on HTTP loopback", () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://127.0.0.1:3000");
  expect(newsletterUnsubscribeLink("synthetic").href).toBe("https://newsletter.example.test/api/newsletter/unsubscribe?token=synthetic");
  expect(newsletterUnavailableLink()).toBe("http://127.0.0.1:3000/newsletter/link");
});

it("redirects a configured old origin with path and query intact", () => {
  const request = new Request(`${legacy}/c/code?a=%2F&b=2&a=3`, { headers: { host: "spoof.example.invalid" } });
  expect(legacyRedirect(request)).toBeUndefined();
  vi.stubEnv("LEGACY_ORIGINS", legacy);
  const redirect = legacyRedirect(request);
  expect(redirect?.status).toBe(301);
  expect(redirect?.headers.get("location")).toBe(`${app}/c/code?a=%2F&b=2&a=3`);
  expect(legacyRedirect(new Request(`${app}/c/code`, { headers: { host: new URL(legacy).host } }))).toBeUndefined();
});

it.each(["/api/auth/callback/example", "/api/integrations/webhook/example", "/api/newsletter/callback", "/api/files/transfer"])(
  "preserves the registered origin at %s", path => {
    const settings = readSiteAddresses({ BETTER_AUTH_URL: app, LEGACY_ORIGINS: legacy });
    const request = new Request(legacy + path);
    expect(legacyRedirect(request, settings)).toBeUndefined();
    expect(acceptsLegacyCallback(request, settings)).toBe(true);
  },
);
it("preserves one-click POST and does not redirect other writes", () => {
  const settings = readSiteAddresses({ BETTER_AUTH_URL: app, LEGACY_ORIGINS: legacy });
  const request = new Request(legacy + "/api/newsletter/unsubscribe", { method: "POST" });
  expect(legacyRedirect(request, settings)).toBeUndefined();
  expect(acceptsLegacyCallback(request, settings)).toBe(true);
  expect(legacyRedirect(new Request(legacy + "/sign-in", { method: "POST" }), settings)).toBeUndefined();
});

it("keeps origin configuration and public link bases out of the callers", async () => {
  const violations: string[] = [];
  for (const root of ["src", "scripts"]) {
    for (const file of await readdir(root, { recursive: true })) {
      const path = join(root, file);
      if (path === "src/lib/site-address.ts" || !/\.[cm]?[jt]sx?$/.test(path)) continue;
      const code = await readFile(path, "utf8");
      const configName = /\b(?:BETTER_AUTH_URL|BETTER_AUTH_TRUSTED_ORIGINS|MARKETING_ORIGIN|LEGACY_ORIGINS|AUTH_COOKIE_DOMAIN|HARVEST_PRODUCTION_ORIGIN|HARVEST_NEWSLETTER_ORIGIN)\b/;
      const readsConfig = configName.test(root === "src" ? code : code.replace(/\b[A-Z_]+:\s*|["'][A-Z_]+["'](?=,)/g, ""));
      const usesRequestHost = /(?:\b(?:window\.)?location\.origin|\.headers\.get\(\s*["'](?:x-forwarded-)?host["']|new URL\([^,\n]+,\s*request\.url\)|\bnextUrl\.(?:origin|host|hostname)\b|\bVERCEL_(?:URL|BRANCH_URL|PROJECT_PRODUCTION_URL)\b|\bNEXT_PUBLIC_[A-Z0-9_]*(?:URL|ORIGIN|HOST|DOMAIN)\b)/i.test(code);
      if (readsConfig || usesRequestHost) violations.push(path);
    }
  }
  expect(violations).toEqual([]);
});

it("never writes a Harvest domain name into code, messages or static files", async () => {
  // The real names belong only in the deploy settings (cloudflare/*.json, environment) and in the docs.
  const violations: string[] = [];
  for (const root of ["src", "scripts", "messages", "public", "cloudflare", "tests/cf07"]) {
    for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
      const path = join(entry.parentPath, entry.name);
      if (!entry.isFile() || path.includes("node_modules") || /^cloudflare\/[^/]+\.json$/.test(path) || !/\.(?:[cm]?[jt]sx?|json|html|css|txt|webmanifest|xml)$/.test(path)) continue;
      if (/\btheharvest(?:os)?\.[a-z]{2,}\b/i.test(await readFile(path, "utf8"))) violations.push(path);
    }
  }
  for (const path of ["next.config.ts", ".env.example"]) {
    if (/\btheharvest(?:os)?\.[a-z]{2,}\b/i.test(await readFile(path, "utf8"))) violations.push(path);
  }
  expect(violations).toEqual([]);
});

describe("the committed staging site address", () => {
  // cloudflare/staging.json is the one place staging's address is set; the deploy writes it to BETTER_AUTH_URL.
  const deploy = JSON.parse(readFileSync("cloudflare/staging.json", "utf8")) as Record<string, string>;
  const env = { BETTER_AUTH_URL: deploy.CF07_STAGING_ORIGIN, HARVEST_PRODUCTION_ORIGIN: deploy.CF07_PRODUCTION_ORIGIN,
    ...deploySiteAddressVars(deploy, "CF07_STAGING", deploy.CF07_STAGING_ORIGIN) };
  const addresses = readWorkerSiteAddresses(env, "staging");

  it("serves the new staging host and keeps the old ones as transition origins", () => {
    expect(addresses.app).toBe(deploy.CF07_STAGING_ORIGIN);
    expect(addresses.legacy).toEqual(deploy.CF07_STAGING_LEGACY_ORIGINS.split(","));
    expect(addresses.legacy).toHaveLength(2);
    expect(addresses).toMatchObject({ trustedOrigins: [addresses.app], cookieDomain: undefined, marketing: addresses.app });
    expect(addresses.app).not.toBe(deploy.CF07_PRODUCTION_ORIGIN);
    expect(servesRequestOrigin(new Request(`${addresses.app}/sign-in`), addresses)).toBe(true);
    expect(servesRequestOrigin(new Request(`${addresses.app}/api/workspaces`, { method: "POST" }), addresses)).toBe(true);
  });

  it.each(addresses.legacy)("sends pages on %s to the new host and still accepts its registered callbacks", (old) => {
    const page = new Request(`${old}/c/CODE?x=1`);
    expect(servesRequestOrigin(page, addresses)).toBe(false);
    expect(legacyRedirect(page, addresses)?.headers.get("location")).toBe(`${addresses.app}/c/CODE?x=1`);
    expect(servesRequestOrigin(new Request(`${old}/api/auth/callback/example`), addresses)).toBe(true);
    expect(servesRequestOrigin(new Request(`${old}/api/newsletter/unsubscribe`, { method: "POST" }), addresses)).toBe(true);
    expect(servesRequestOrigin(new Request(`${old}/api/workspaces`, { method: "POST" }), addresses)).toBe(false);
  });

  it("refuses every other host", () => {
    for (const other of [deploy.CF07_PRODUCTION_ORIGIN, "https://elsewhere.example.invalid", addresses.app.replace("https:", "http:")]) {
      for (const path of ["/sign-in", "/api/auth/callback/example"]) {
        const request = new Request(other + path);
        expect(servesRequestOrigin(request, addresses)).toBe(false);
        expect(legacyRedirect(request, addresses)).toBeUndefined();
      }
    }
  });

  it("builds staging links, feeds and QR addresses on the new host", () => {
    vi.stubEnv("BETTER_AUTH_URL", deploy.CF07_STAGING_ORIGIN);
    for (const [build, path] of builders) expect(build()).toBe(deploy.CF07_STAGING_ORIGIN + path);
  });
});

it("shares the public ministry address while authentication stays on the app", () => {
  vi.stubEnv("MARKETING_ORIGIN", "https://public.example.invalid");
  expect(bioLink("synthetic")).toBe("https://public.example.invalid/@synthetic");
  expect(appOrigin()).toBe(app);
});

describe("the public page address (link in bio)", () => {
  it("is /@handle everywhere: the path helper and the absolute link agree", () => {
    expect(bioPath("grace-church")).toBe("/@grace-church");
    expect(bioPath("")).toBe("/@");
    expect(bioLink("grace-church")).toBe(`${new URL(bioLink("grace-church")).origin}${bioPath("grace-church")}`);
  });
});
