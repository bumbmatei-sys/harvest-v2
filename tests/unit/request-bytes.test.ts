import { expect, it } from "vitest";
import { readBoundedBytes } from "../../src/server/request-json";

const post = (body: BodyInit | null, headers: HeadersInit = {}) => new Request("https://app.example.invalid/x", { method: "PUT", body, headers, duplex: "half" } as RequestInit);
it("reads a body within the bound", async () => { expect((await readBoundedBytes(post(new Uint8Array([1, 2, 3])), 3)).length).toBe(3); });
it("refuses a body over the bound with 413, ignoring a smaller Content-Length", async () => {
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(6)); c.enqueue(new Uint8Array(6)); c.close(); } });
  await expect(readBoundedBytes(post(stream, { "content-length": "1" }), 10)).rejects.toMatchObject({ status: 413 });
});
it("an empty body is empty bytes", async () => { expect((await readBoundedBytes(post(null), 10)).length).toBe(0); });
