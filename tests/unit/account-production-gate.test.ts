import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Production with no switch set: every signed-in account page and account API answers "not found" unless it is listed below as meant to be open.
// A new page or route fails here until it is gated or listed.
vi.mock("server-only", () => ({}));
vi.mock("@/server/page-session", () => ({ pageSession: async () => ({ user: { id: "person", name: "Person", email: "person@example.test" }, session: { id: "s", createdAt: new Date() } }) }));
const reads = vi.hoisted(() => ({ db: vi.fn((): unknown => { throw new Error("REACHED_THE_DATABASE"); }), activity: vi.fn(async () => []) }));
vi.mock("@/db/client", () => ({ getDb: reads.db }));
vi.mock("@/server/personal-activity", () => ({ listPersonalActivity: reads.activity }));
vi.mock("@/server/free-create", () => ({ freeCreateOptions: async () => undefined }));
// What followed ministries and communities posted is not one of the closed tools.
vi.mock("@/server/followed-feed", () => ({ followedActivity: async () => ({ items: [] }) }));
vi.mock("@/server/http", async (original) => ({ ...(await original<typeof import("@/server/http")>()), verifiedUser: async () => "person", verifyOrigin: () => {} }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key, getLocale: async () => "en", getFormatter: async () => ({}) }));

/** Meant to be open in production: the person's own account, its settings and its data rights. */
const open: Record<string, string> = {
  "src/app/account/activity/page.tsx": "the person's own activity; gated content is left out of it",
  "src/app/account/delete/page.tsx": "deleting the account",
  "src/app/account/downloads/page.tsx": "only redirects to Resources, which is gated",
  "src/app/account/prayer/page.tsx": "only redirects to Communities, which is gated",
  "src/app/account/help/page.tsx": "help",
  "src/app/account/onboarding/page.tsx": "the account's first set-up",
  "src/app/account/preferences/appearance/page.tsx": "appearance",
  "src/app/account/preferences/page.tsx": "settings",
  "src/app/account/preferences/apps/[tool]/page.tsx": "a personal tool's place in Settings (no data)",
  "src/app/account/profile/page.tsx": "the person's profile",
  "src/app/account/saved/page.tsx": "Discover saves; pins are left out when their screens are closed",
  "src/app/account/welcome/page.tsx": "the signed-in Home",
  "src/app/api/account/correction-requests/route.ts": "asking a ministry the person belongs to for a correction: a data right",
  "src/app/api/account/data/route.ts": "download my data",
  "src/app/api/account/delete/route.ts": "deleting the account",
  "src/app/api/account/devices/route.ts": "the person's own signed-in devices, and signing them out",
  "src/app/api/account/email/route.ts": "changing the sign-in email",
  "src/app/api/account/home-prefs/route.ts": "which apps the person pinned",
  "src/app/api/account/export-allowance/route.ts": "whether the person's own downloads are over the hourly limit; a yes or a refusal, no data",
  "src/app/api/account/first-steps/route.ts": "the account's own \"First steps\" card",
  "src/app/api/account/onboarding/resume/route.ts": "the account's unfinished first set-up (own row)",
  "src/app/api/account/onboarding/route.ts": "the account's first set-up",
  "src/app/api/account/photo/[userId]/route.ts": "profile photos",
  "src/app/api/account/photo/route.ts": "profile photo",
  "src/app/api/account/places/route.ts": "a town from the built-in list, for the ministry's map pin screen; no personal data",
  "src/app/api/account/profile/route.ts": "the person's profile",
};

const root = process.cwd();
const files = (dir: string, name: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name), name) : entry.name === name ? [join(dir, entry.name)] : []);
const all = [...files(join(root, "src/app/account"), "page.tsx"), ...files(join(root, "src/app/api/account"), "route.ts")].map((path) => relative(root, path)).sort();
const methods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const id = "00000000-0000-4000-8000-000000000000";
const params = { params: Promise.resolve({ slug: "example", fileId: id, applicationId: id, receiptId: id, userId: id, tool: "prayer", id }), searchParams: Promise.resolve({}) };
const notFound = async (run: () => unknown) => {
  try { const result = await run(); return result instanceof Response ? String(result.status) : "rendered"; }
  catch (error) { const digest = String((error as { digest?: unknown }).digest ?? ""); return digest.includes("404") ? "404" : digest.split(";")[0] || (error as Error).message; }
};

beforeAll(() => {
  for (const key of Object.keys(process.env)) if (/^(HARVEST|VERCEL|NEXT_PUBLIC_HARVEST)_/.test(key)) vi.stubEnv(key, undefined as unknown as string);
});
afterEach(() => { vi.stubEnv("NODE_ENV", "test"); });

describe("account pages and APIs in production with nothing switched on", () => {
  it("lists only files that exist", () => { for (const path of Object.keys(open)) expect(all, path).toContain(path); });
  it.each(all.filter((path) => !(path in open)))("%s answers not found", async (path) => {
    // Loaded as in any test run; only the switches are read as production would.
    const module_ = (await import(join(root, path))) as Record<string, (...args: unknown[]) => unknown>;
    vi.stubEnv("NODE_ENV", "production");
    if (path.endsWith("page.tsx")) { expect(await notFound(() => module_.default(params))).toBe("404"); return; }
    const handlers = methods.filter((method) => method in module_);
    expect(handlers.length).toBeGreaterThan(0);
    for (const method of handlers) expect(await notFound(() => module_[method](new Request("https://example.test/api?from=2026-01-01&to=2026-01-02", { method, ...(method === "GET" ? {} : { body: "{}" }) }), params)), method).toBe("404");
  }, 60_000);
  it("src/app/account/prayer/page.tsx redirects to /account/communities", async () => {
    const page = (await import(join(root, "src/app/account/prayer/page.tsx"))) as { default: (...args: unknown[]) => unknown };
    vi.stubEnv("NODE_ENV", "production");
    let digest = "";
    try { await page.default(params); } catch (error) { digest = String((error as { digest?: unknown }).digest ?? ""); }
    expect(digest).toMatch(/^NEXT_REDIRECT;[^;]*;\/account\/communities;/);
  }, 60_000);
  // Activity stays open, but what it would list of Notes, Prayer and Calendar is not even read while those are closed.
  it("Activity reads no notes, prayers or reminders while they are closed", async () => {
    const page = (await import(join(root, "src/app/account/activity/page.tsx"))) as { default: (...args: unknown[]) => Promise<unknown> };
    reads.db.mockReturnValueOnce({});
    vi.stubEnv("NODE_ENV", "production");
    expect(await notFound(() => page.default(params))).toBe("rendered");
    expect(reads.activity).not.toHaveBeenCalled();
  }, 60_000);
});
