import { createServer } from "node:http";
import { expect, it, vi } from "vitest";
import { S3Storage } from "../../src/server/storage/s3";

vi.mock("server-only", () => ({}));

/** A store that answers at once and sends the object's second half later (or never). */
async function read(secondHalfAfter: number | null, whole: number) {
  const half = Buffer.alloc(64 * 1024, 7);
  const server = createServer((_, response) => {
    response.writeHead(200, { "Content-Length": String(half.length * 2), "Content-Type": "application/octet-stream" });
    response.write(half);
    if (secondHalfAfter !== null) setTimeout(() => response.end(half), secondHalfAfter);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  try {
    const storage = new S3Storage({ endpoint: `http://127.0.0.1:${(server.address() as { port: number }).port}`, region: "auto", bucket: "fixture", accessKeyId: "fixture", secretAccessKey: "fixture" },
      { answer: 300, whole });
    return (await new Response(await storage.open("workspaces/a/files/b")).arrayBuffer()).byteLength;
  } finally { server.closeAllConnections(); server.close(); }
}

it("reads a whole object that takes longer to arrive than the wait for the store to answer", async () => {
  expect(await read(700, 5_000)).toBe(128 * 1024);
});
it("still gives up on an object that never arrives whole", async () => {
  await expect(read(null, 300)).rejects.toThrow();
});
