import { expect, it, vi } from "vitest";

// A public picture's redirect: the browser that asked may keep it, for less time than the signed address it leads to lasts.
vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/server/public-read-limit", () => ({ throttlePublicRead: async () => null }));
vi.mock("@/server/storage", () => ({ getFileStorage: () => ({ presignDownload: async () => "https://files.example.invalid/signed" }) }));
vi.mock("@/server/link-in-bio", () => ({ publicBioGalleryPhoto: async (_db: unknown, handle: string) => handle === "grace" ? { key: "k", name: "n.webp", mime: "image/webp" } : null }));
vi.mock("@/server/ministry-profile", () => ({ ministryProfileImage: async () => "https://files.example.invalid/signed" }));

const request = new Request("http://localhost:3000/x");

it("a gallery picture", async () => {
  const { GET } = await import("../../src/app/l/[handle]/gallery/[fileId]/route");
  const shown = await GET(request, { params: Promise.resolve({ handle: "grace", fileId: "a" }) });
  expect([shown.status, shown.headers.get("cache-control")]).toEqual([302, "private, max-age=45"]);
  const gone = await GET(request, { params: Promise.resolve({ handle: "nobody", fileId: "a" }) });
  expect([gone.status, gone.headers.get("cache-control")]).toEqual([404, "no-store"]);
});

it("a ministry's picture", async () => {
  const { GET } = await import("../../src/app/api/public/ministries/[tenantId]/profile/images/[field]/route");
  const shown = await GET(request, { params: Promise.resolve({ tenantId: "t", field: "logo" }) });
  expect([shown.status, shown.headers.get("cache-control")]).toEqual([302, "private, max-age=45"]);
});
