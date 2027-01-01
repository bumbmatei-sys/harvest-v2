import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
import { readSiteAddresses, servesRequestOrigin } from "../../src/lib/site-address";

// Two host names, one app: what the website address may reach, at the proxy and at the Worker's host check.
const app = "https://app.example.test", website = "https://site.example.test";
const addresses = readSiteAddresses({ BETTER_AUTH_URL: app, MARKETING_ORIGIN: website });
const two = () => { vi.stubEnv("BETTER_AUTH_URL", app); vi.stubEnv("MARKETING_ORIGIN", website); };
const on = (origin: string, path: string, init: ConstructorParameters<typeof NextRequest>[1] = {}) =>
  new NextRequest(`${origin}${path}`, { ...init, headers: { host: new URL(origin).host, cookie: "harvest.session_token=forged", authorization: "Bearer forged", ...init?.headers as Record<string, string> } });
const forwarded = (response: Response) => (response.headers.get("x-middleware-override-headers") ?? "").split(",");

afterEach(() => vi.unstubAllEnvs());

describe("the proxy on the website address", () => {
  it("passes a public page on without any cookie or credential", async () => {
    two();
    const response = await proxy(on(website, "/@grace"));
    expect(response.status).toBe(200);
    expect(forwarded(response)).not.toContain("cookie");
    expect(forwarded(response)).not.toContain("authorization");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("leaves the app address as it was, cookie included", async () => {
    two();
    expect(forwarded(await proxy(on(app, "/@grace")))).toContain("cookie");
    expect(forwarded(await proxy(on(app, "/sign-in")))).toContain("cookie");
  });
  it.each(["/", "/sign-in", "/api/auth/get-session", "/workspaces", "/account", "/l/grace", "/sw.js", "/manifest.webmanifest"])("refuses %s there without redirecting", async (path) => {
    two();
    const response = await proxy(on(website, path));
    expect([response.status, response.headers.get("location")]).toEqual([404, null]);
  });
  it("refuses a write to the app's API even with a matching Origin", async () => {
    two();
    expect((await proxy(on(website, "/api/workspaces", { method: "POST", headers: { origin: app } }))).status).toBe(404);
  });
  it("changes nothing when there is one address", async () => {
    vi.stubEnv("BETTER_AUTH_URL", app); vi.stubEnv("MARKETING_ORIGIN", "");
    expect((await proxy(on(website, "/sign-in"))).status).toBe(200);
    expect(forwarded(await proxy(on(app, "/@grace")))).toContain("cookie");
  });
});

describe("the Worker's host check", () => {
  const serves = (url: string, method = "GET") => servesRequestOrigin(new Request(url, { method }), addresses);
  it("serves the app address, and the website only for public pages and their actions", async () => {
    expect(serves(`${app}/sign-in`)).toBe(true);
    expect(serves(`${website}/@grace`)).toBe(true);
    expect(serves(`${website}/@grace/report`, "POST")).toBe(true);
    expect(serves(`${website}/_next/static/chunks/a.js`)).toBe(true);
    for (const path of ["/sign-in", "/api/auth/get-session", "/api/workspaces", "/api/files/transfer", "/sw.js"]) expect(serves(`${website}${path}`)).toBe(false);
  });
  it("refuses look-alike hosts and addresses that only mention ours", async () => {
    for (const url of ["https://site.example.test.evil.test/@grace", "https://evil.test/@grace", "http://site.example.test/@grace", "https://www.site.example.test/@grace",
      "https://evil.test/@grace?host=site.example.test", "https://site.example.test:8443/@grace"]) expect(serves(url)).toBe(false);
  });
});
