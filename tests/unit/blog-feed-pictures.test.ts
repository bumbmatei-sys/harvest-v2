import { afterEach, expect, it, vi } from "vitest";
import { defaultBrand } from "@/lib/email/blocks";

const publicBlogFeed = vi.hoisted(() => vi.fn());
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/blog", () => ({ publicBlogFeed }));
vi.mock("@/server/blog-mode", () => ({ blogEnabled: () => true }));
vi.mock("@/server/public-read-limit", () => ({ throttlePublicRead: async () => null }));
import { GET } from "@/app/blog/[handle]/rss.xml/route";

afterEach(() => { vi.unstubAllEnvs(); });

it("gives the feed of a block article Harvest's own pictures from this app's address", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.org");
  publicBlogFeed.mockResolvedValue({ handle: "grace", title: "Grace", intro: null, items: [{ slug: "one", title: "One", excerpt: "", publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
    body: { kind: "harvest-blocks-v1", doc: { version: 2, brand: defaultBrand, blocks: [{ id: "verse", type: "verse", text: "Pray without ceasing.", reference: "", imageUrl: "", alt: "", art: "verse" }] } } }] });
  const response = await GET(new Request("https://app.example.org/blog/grace/rss.xml"), { params: Promise.resolve({ handle: "grace" }) });
  expect(response.status).toBe(200);
  const xml = await response.text();
  expect(xml).toContain("https://app.example.org/email/verse.jpg");
  expect(xml).not.toMatch(/example\.(test|invalid)/);
});
