import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readPersonalJson } from "@/server/request-json";

vi.mock("server-only", () => ({}));

const routes = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? routes(join(folder, entry.name)) : entry.name === "route.ts" ? [join(folder, entry.name)] : []);
const post = (body: string) => new Request("https://app.example.invalid/api/account/prayers", { method: "POST", body });

describe("a person's own writes", () => {
  it("never read a body without a size limit", () => {
    const unbounded = [...routes("src/app/api/account"), ...routes("src/app/api/profile")]
      .filter((file) => /request\.(json|text|formData|arrayBuffer|blob)\(/.test(readFileSync(file, "utf8")));
    expect(unbounded).toEqual([]);
  });

  it("refuses a body over 64 KB with 413, and reads one under it", async () => {
    await expect(readPersonalJson(post(JSON.stringify({ title: "x".repeat(70_000) })))).rejects.toMatchObject({ status: 413 });
    await expect(readPersonalJson(post('{"title":"Synthetic"}'))).resolves.toEqual({ title: "Synthetic" });
  });
});
