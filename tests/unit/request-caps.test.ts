import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { bodyCap, capRequestBody, defaultBodyCap, ownReaders, routeCaps } from "../../src/lib/request-caps";
import { emailDocumentSchema, defaultBrand, newBlock } from "../../src/lib/email/blocks";
import { automationPatch } from "../../src/lib/newsletter-automations";
import { sanitizeDocContent, docLimits } from "../../src/lib/docs";
import { proxy } from "../../src/proxy";

const origin = "http://localhost:3000";
const id = "00000000-0000-4000-8000-000000000000";
const post = (path: string, body: BodyInit, method = "POST") => new Request(`${origin}${path}`, { method, body, headers: { origin, "content-type": "application/json" }, ...({ duplex: "half" } as object) });
/** Through the guard: the refusal, or the text the route would read. */
const through = async (request: Request) => { const result = await capRequestBody(request); return result instanceof Response ? result : result.text(); };

/** The largest things our own editors send, in three-byte letters. */
const letters = (count: number) => "字".repeat(count);
function fullDoc(limit: number) {
  const content: unknown[] = [], doc = { type: "doc", content };
  const size = () => Buffer.byteLength(JSON.stringify(doc));
  for (let n = 16_384; n >= 1; n = Math.floor(n / 2)) for (;;) { content.push({ type: "paragraph", content: [{ type: "text", text: letters(n) }] }); if (size() > limit) { content.pop(); break; } }
  return doc;
}
function fullEmail() {
  const email = { version: 2 as const, brand: defaultBrand, blocks: [] as unknown[] };
  const seed = newBlock("text", {}, "seed") as object;
  for (let n = 16_000, k = 0; n >= 1 && email.blocks.length < 50; n = Math.floor(n / 2)) while (email.blocks.length < 50) {
    email.blocks.push({ ...seed, id: `txt-${k++}`, doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: letters(n) }] }] } });
    if (!emailDocumentSchema.safeParse(email).success) { email.blocks.pop(); break; }
  }
  return emailDocumentSchema.parse(email);
}

describe("request body cap", () => {
  it("lets a body through unchanged up to the cap and refuses one byte more with a plain sentence", async () => {
    const at = "a".repeat(defaultBodyCap);
    expect(await through(post("/api/anything", at))).toBe(at);
    const refused = await through(post("/api/anything", `${at}a`)) as Response;
    expect(refused.status).toBe(413);
    expect(await refused.json()).toEqual({ error: "This is too large to save. Make it shorter or split it." });
    expect(refused.headers.get("cache-control")).toBe("private, no-store");
  });
  it("counts what arrives, not what the length header claims, and stops reading at the cap", async () => {
    let sent = 0;
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({ pull(controller) { sent++; controller.enqueue(new Uint8Array(64 * 1024)); }, cancel: cancelled });
    const request = post("/api/anything", body);
    request.headers.set("content-length", "10");
    expect((await through(request) as Response).status).toBe(413);
    expect(cancelled).toHaveBeenCalled();
    expect(sent).toBeLessThan(defaultBodyCap / (64 * 1024) + 4);
  });
  it("leaves reads and routes with their own reader alone", async () => {
    const read = new Request(`${origin}/api/anything`);
    expect(await capRequestBody(read)).toBe(read);
    const upload = post("/api/account/photo", "x".repeat(defaultBodyCap + 1));
    expect(await capRequestBody(upload)).toBe(upload);
  });
  it("passes the largest things the editors send", async () => {
    const automation = { version: 1, name: letters(100), trigger: { type: "list", listId: id },
      steps: Array.from({ length: 12 }, (_, n) => ({ id: `step${n}`, type: "email", subject: letters(150), preheader: letters(200), content: fullEmail() })) };
    automationPatch.parse(automation);
    const course = { version: 1, draft: { kind: "course", summary: letters(2000), lessons: Array.from({ length: 50 }, () => ({ title: letters(120), body: fullDoc(28_000), scripture: letters(2000), outline: Array.from({ length: 30 }, () => letters(200)) })) } };
    const csv = `a,b\r\n${`"${'""'.repeat(520)}",x\r\n`.repeat(4999)}`.slice(0, 5 * 1024 * 1024);
    for (const [method, path, body] of [
      ["PATCH", `/api/workspaces/${id}/docs/${id}/pages/${id}`, { content: sanitizeDocContent(fullDoc(docLimits.contentBytes)), version: 1 }],
      ["PATCH", `/api/workspaces/${id}/newsletter/automations/${id}`, automation],
      ["PUT", `/api/workspaces/${id}/catalog/${id}`, course],
      ["POST", `/api/workspaces/${id}/docs/import`, { format: "markdown", text: letters(1_000_000) }],
      ["POST", `/api/workspaces/${id}/docs/${id}/import`, { format: "markdown", text: letters(1_000_000) }],
      ["POST", `/api/workspaces/${id}/crm/imports`, { entity: "person", csv }],
    ] as const) {
      const text = JSON.stringify(body);
      expect(await through(post(path, text, method)), path).toBe(text);
    }
  });
  it("guards the server's own front door, after the address and origin checks", async () => {
    vi.stubEnv("BETTER_AUTH_URL", origin);
    const refused = await proxy(new NextRequest(post("/api/anything", "a".repeat(defaultBodyCap + 1))));
    expect(refused.status).toBe(413);
    expect((await proxy(new NextRequest(post("/api/anything", "{}")))).status).toBe(200);
    // Another site is refused on its origin, before any of the body is read.
    const foreign = new NextRequest(post("/api/anything", "a".repeat(defaultBodyCap + 1)));
    foreign.headers.set("origin", "https://elsewhere.example.test");
    expect((await proxy(foreign)).status).toBe(403);
    vi.unstubAllEnvs();
  });
});

describe("every route that reads a body", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name)) : entry.name === "route.ts" ? [join(dir, entry.name)] : []);
  // Each route file as the address it answers, with a made-up value for every part in brackets.
  const routes = files("src/app").map((file) => ({ file, source: readFileSync(file, "utf8"), path: file.slice("src/app".length, -"/route.ts".length).replace(/\/\([^)]+\)/g, "").replace(/\[\.\.\.[^\]]+\]/g, "a/b").replace(/\[[^\]]+\]/g, id) }));
  it("that reads something else than JSON is listed as having its own reader", () => {
    const others = routes.filter((route) => /\.(formData|arrayBuffer|blob)\(\)|readBoundedBytes|request\.body/.test(route.source));
    expect(others.length).toBeGreaterThan(3);
    for (const route of others) expect(bodyCap(route.path), route.file).toBeNull();
  });
  it("that states a larger limit of its own is given at least that much", () => {
    for (const route of routes) for (const [, value] of route.source.matchAll(/(?:maxJsonBytes: |readBoundedJson\([^\n]*?)([0-9]{1,3}(?:_[0-9]{3})+)/g)) {
      const cap = bodyCap(route.path);
      if (cap !== null) expect(cap, route.file).toBeGreaterThanOrEqual(Number(value.replaceAll("_", "")));
    }
  });
  it("has no entry here for an address that no longer exists", () => {
    for (const pattern of [...ownReaders, ...routeCaps.map(([pattern]) => pattern)]) {
      expect(routes.some((route) => pattern.test(route.path)), String(pattern)).toBe(true);
    }
  });
});
