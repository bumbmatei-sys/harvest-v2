import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { onWebsiteHost, readSiteAddresses, visitorOrigin, websiteOrigin } from "../../src/lib/site-address";
import { websiteAllows } from "../../src/lib/website-address";

const two = readSiteAddresses({ BETTER_AUTH_URL: "https://app.example.test", MARKETING_ORIGIN: "https://site.example.test" });
const one = readSiteAddresses({ BETTER_AUTH_URL: "https://app.example.test" });
const host = (value: string) => new Request("https://anything.example.test/", { headers: { host: value } });

describe("the website address", () => {
  it("is separate only when the setting differs from the app address", () => {
    expect(websiteOrigin(one)).toBeUndefined();
    expect(websiteOrigin(two)).toBe("https://site.example.test");
    expect(onWebsiteHost(host("app.example.test"), one)).toBe(false);
  });
  it.each(["site.example.test", "SITE.example.TEST", "site.example.test.", "site.example.test:443"])("reads the host %s as the website", (value) => {
    expect(onWebsiteHost(host(value), two)).toBe(true);
  });
  it.each(["app.example.test", "site.example.test.evil.test", "evil.test", "site.example.test:8443", "user@site.example.test", "site.example.test, app.example.test", ""])("does not read %s as the website", (value) => {
    expect(onWebsiteHost(host(value), two)).toBe(false);
  });
  it("ignores a forwarded host", () => {
    expect(onWebsiteHost(new Request("https://app.example.test/", { headers: { host: "app.example.test", "x-forwarded-host": "site.example.test" } }), two)).toBe(false);
  });

  it.each(["/@grace", "/@grace/ministry", "/@grace/give", "/@grace/events", "/@grace/events/prayer-night", "/@grace/events/prayer-night/cover",
    "/@grace/photo", "/@grace/banner", "/@grace/gallery/0b9a4a44-1111-4222-8333-944444444444", "/@grace/qr", "/@grace/message", "/@grace/signup/sunday-news",
    "/_next/static/chunks/app.js", "/_next/static/chunks/app/l/%5Bhandle%5D/page-1a.js", "/_next/static/chunks/app/l/[handle]/page-1a.js"])("reads %s", (path) => {
    expect(websiteAllows("GET", path)).toBe(true);
    expect(websiteAllows("HEAD", path)).toBe(true);
  });
  it.each(["/@grace/message", "/@grace/click", "/@grace/report", "/@grace/signup/sunday-news/submit"])("takes a visitor's POST to %s", (path) => {
    expect(websiteAllows("POST", path)).toBe(true);
  });
  it.each(["/", "/sign-in", "/api/auth/get-session", "/api/f/sunday-news", "/workspaces/1", "/account", "/platform", "/l/grace", "/c/abc", "/give/grace", "/blog/grace",
    "/sw.js", "/manifest.webmanifest", "/offline.html", "/_next/image", "/_next/data/x.json", "/@", "/@Grace", "/%40grace", "/@grace/events/prayer-night/rsvp",
    "/@grace/events/prayer-night/link", "/@grace/settings", "/@grace/gallery/..", "/@grace/../api/auth", "/@grace//photo", "/@grace/events/a%2F..%2F..%2Fapi", "/_next/static/../../sign-in", "/_next/static/%2E%2E/sign-in", "/_next/static/a%2Fb"])("refuses %s", (path) => {
    expect(websiteAllows("GET", path)).toBe(false);
  });
  it.each(["PUT", "PATCH", "DELETE", "OPTIONS"])("refuses %s on a page", (method) => {
    expect(websiteAllows(method, "/@grace")).toBe(false);
    expect(websiteAllows(method, "/@grace/report")).toBe(false);
  });
  it("refuses a POST to a page, so no server action is reachable", () => {
    expect(websiteAllows("POST", "/@grace")).toBe(false);
    expect(websiteAllows("POST", "/@grace/ministry")).toBe(false);
  });

  it("expects a visitor's write to come from the address it was sent to", () => {
    expect(visitorOrigin(host("site.example.test"), two)).toBe("https://site.example.test");
    expect(visitorOrigin(host("app.example.test"), two)).toBe("https://app.example.test");
    expect(visitorOrigin(host("evil.test"), two)).toBe("https://app.example.test");
  });
});

// Every page and route under /@handle is decided here, so a new one cannot be forgotten: it is either served on the website address or named as not.
const onWebsite: Record<string, "GET" | "POST" | "both"> = {
  "": "GET", ministry: "GET", give: "GET", events: "GET", courses: "GET", photo: "GET", banner: "GET", qr: "GET", message: "both", click: "POST", report: "POST",
  "events/[slug]": "GET", "events/[slug]/cover": "GET", "gallery/[fileId]": "GET", "live/[event]": "GET", pdfs: "GET", "pdf/[file]": "GET", "pdf/[file]/grant": "GET", "signup/[slug]": "GET", "signup/[slug]/submit": "POST",
  booking: "GET", "booking/slots": "GET", "booking/hold": "POST", "booking/confirm": "POST",
};
/** Answers about a signed-in person: the website address has none, and the page sends those to the app. */
const appOnly = ["events/[slug]/rsvp", "events/[slug]/link"];

describe("every route under /@handle", () => {
  const root = "src/app/l/[handle]";
  const routes = readdirSync(root, { recursive: true, encoding: "utf8" }).map((file) => file.split("\\").join("/"))
    .filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file)).map((file) => file.replace(/\/?(page\.tsx|route\.ts)$/, "")).sort();
  const address = (route: string) => `/@grace${route ? `/${route.replace(/\[[^\]]+\]/g, "abc-123")}` : ""}`;

  it("is listed as served on the website address or as refused there", () => {
    expect(routes).toEqual([...Object.keys(onWebsite), ...appOnly].sort());
  });
  it.each(Object.entries(onWebsite))("serves %s", (route, methods) => {
    expect(websiteAllows("GET", address(route))).toBe(methods !== "POST");
    expect(websiteAllows("POST", address(route))).toBe(methods !== "GET");
  });
  it.each(appOnly)("refuses %s", (route) => {
    expect([websiteAllows("GET", address(route)), websiteAllows("POST", address(route))]).toEqual([false, false]);
  });
});
