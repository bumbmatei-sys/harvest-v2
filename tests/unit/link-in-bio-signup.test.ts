import { beforeEach, describe, expect, it, vi } from "vitest";

// The public page's own sign-up address: only a sign-up the published page shows, and the write rule for public pages.
const lookup = vi.fn(), form = vi.fn(async () => Response.json({ accepted: true })), check = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => ({}) }));
vi.mock("../../src/server/link-in-bio", () => ({ lookupPublicBio: lookup }));
vi.mock("../../src/server/link-in-bio-mode", () => ({ linkInBioEnabled: () => true }));
vi.mock("../../src/server/crm-form-http", () => ({ respondToCrmForm: form }));
vi.mock("../../src/server/http", () => ({ verifyVisitorOrigin: check, errorResponse: () => new Response(null, { status: 500 }) }));
const { respondToBioSignup } = await import("../../src/server/link-in-bio-signup");

const ask = (handle: string, slug: string, submit = false) => respondToBioSignup(new Request("https://site.example.test/"), { params: Promise.resolve({ handle, slug }) }, submit);
beforeEach(() => { vi.clearAllMocks(); lookup.mockResolvedValue({ tabs: [{ blocks: [{ type: "newsletter", slug: "sunday-news" }, { type: "form", slug: "join-us" }] }] }); });

describe("sign-up under /@handle", () => {
  it("passes a shown sign-up to the hosted form with the public page's write rule", async () => {
    expect((await ask("grace", "sunday-news", true)).status).toBe(200);
    expect(form).toHaveBeenCalledWith(expect.any(Request), expect.anything(), true, check);
  });
  it.each(["join-us", "another-form"])("answers %s like a missing page", async (slug) => {
    expect((await ask("grace", slug)).status).toBe(404);
    expect(form).not.toHaveBeenCalled();
  });
  it("answers a page that is not published, or a handle that cannot exist, the same way", async () => {
    lookup.mockResolvedValue(null);
    expect((await ask("grace", "sunday-news")).status).toBe(404);
    expect((await ask("Not A Handle", "sunday-news")).status).toBe(404);
  });
});
