import { describe, expect, it } from "vitest";
import { createServerBibleClient } from "../../src/lib/bible/server-client";
import { bibleDeviceKey } from "../../src/lib/bible/device-store";
import { UPLOAD_BODY_LIMIT } from "../../src/lib/bible/upload-limits";
import { syntheticBibleFetch } from "../fixtures/bible/fetch";

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value), removeItem: (key: string) => void data.delete(key),
    key: (index: number) => [...data.keys()][index] ?? null, get length() { return data.size; }, data };
}
const range = { book: "JHN", chapter: 1, verse: 1 };
const onDevice = { id: "device-1", kind: "bookmark", version: "KJV", range, createdAt: "2026-12-01T10:00:00.000Z" };
const serverItem = { id: "11111111-1111-4111-8111-111111111111", kind: "reflection", version: "KJV", range: { ...range, verse: 2 }, text: "Kept on the server", createdAt: "2026-12-02T10:00:00.000Z", updatedAt: "2026-12-02T10:00:00.000Z" };

function server(options: { uploadFails?: 400 | 413 | 503 | "offline"; refuse?: string[] } = {}) {
  const calls: { method: string; path: string; body?: unknown }[] = [], text = syntheticBibleFetch();
  let failing = options.uploadFails;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "https://harvest.example.invalid");
    if (!url.pathname.startsWith("/api/account/")) return text(input);
    const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, path: url.pathname + url.search, ...(body ? { body } : {}) });
    if (url.pathname.endsWith("/upload")) {
      if (failing === "offline") throw new TypeError("offline");
      if (failing) return new Response(null, { status: failing });
      const refused = (body.items as { id: string }[]).map((value) => value.id).filter((id) => options.refuse?.includes(id));
      return Response.json({ uploaded: body.items.length - refused.length, refused });
    }
    if (method === "GET") return Response.json({ saved: [serverItem] });
    return Response.json(method === "DELETE" ? { id: body.id, removed: true } : { ...body, id: serverItem.id, createdAt: serverItem.createdAt });
  }) as typeof fetch;
  return { fetcher, calls, recover: () => { failing = undefined; } };
}
const stored = () => {
  const storage = memoryStorage();
  storage.setItem(bibleDeviceKey("ana"), JSON.stringify({ saved: [onDevice], settings: { theme: "sepia" }, last: { version: "KJV", book: "PSA", chapter: 23 } }));
  return storage;
};
const onThisDevice = (storage: ReturnType<typeof memoryStorage>) => JSON.parse(storage.getItem(bibleDeviceKey("ana"))!) as { saved: unknown[]; settings: { theme: string } };

describe("a signed-in person's saved verses", () => {
  it("moves what the device kept to the server once, keeping settings and position on the device", async () => {
    const storage = stored(), { fetcher, calls } = server();
    const client = createServerBibleClient({ fetcher, storage, owner: "ana" });
    expect(await client.personal.listSaved()).toEqual([serverItem]);
    await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/account/bible/saved/upload", "GET /api/account/bible/saved", "GET /api/account/bible/saved?version=KJV&book=JHN&chapter=1"]);
    expect(calls[0].body).toEqual({ items: [onDevice] });
    expect(onThisDevice(storage)).toMatchObject({ saved: [], settings: { theme: "sepia" } });
    expect(await client.personal.getLastPosition()).toMatchObject({ book: "PSA" });
  });

  it("goes on reading and writing when the upload fails, keeps the device copy and sends it again", async () => {
    for (const failure of [503, 400, "offline"] as const) {
      const storage = stored(), { fetcher, calls, recover } = server({ uploadFails: failure });
      const client = createServerBibleClient({ fetcher, storage, owner: "ana" });
      expect(await client.personal.listSaved()).toEqual([serverItem]);
      expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toEqual([serverItem]);
      await expect(client.personal.addBookmark("KJV", range)).resolves.toMatchObject({ kind: "bookmark" });
      expect(onThisDevice(storage).saved).toHaveLength(1);
      recover();
      await client.personal.listSaved();
      expect(onThisDevice(storage).saved).toEqual([]);
      expect(calls.filter((call) => call.path.endsWith("/upload")).length).toBeGreaterThan(1);
    }
  });

  it("sends long notes in several batches, repeats only the one that failed, and sets aside one too big to ever send", async () => {
    const storage = memoryStorage(), note = (id: string, length: number) => ({ id, kind: "reflection", version: "KJV", range, text: "a".repeat(length), createdAt: onDevice.createdAt, updatedAt: onDevice.createdAt });
    const huge = note("too-big", 700_000);
    storage.setItem(bibleDeviceKey("ana"), JSON.stringify({ saved: [note("first", 400_000), note("second", 400_000), huge] }));
    const { fetcher, calls } = server();
    let uploads = 0, told = 0;
    const flaky = (async (input: RequestInfo | URL, init?: RequestInit) => String(input).endsWith("/upload") && ++uploads === 2 ? new Response(null, { status: 503 }) : fetcher(input, init)) as typeof fetch;
    const client = createServerBibleClient({ fetcher: flaky, storage, owner: "ana", onTooLong: () => told++ });
    await client.personal.listSaved();
    expect((onThisDevice(storage).saved as { id: string }[]).map((item) => item.id)).toEqual(["second", "too-big"]);
    await client.personal.listSaved();
    const sent = calls.filter((call) => call.path.endsWith("/upload")).map((call) => (call.body as { items: { id: string }[] }).items.map((item) => item.id));
    expect(sent).toEqual([["first"], ["second"]]);
    expect((onThisDevice(storage).saved as { id: string }[]).map((item) => item.id)).toEqual(["too-big"]);
    expect(told).toBe(1);
  });

  it("keeps the order and the size under the limit in every send, and sets aside a single item the server still calls too large", async () => {
    const storage = memoryStorage(), ids = Array.from({ length: 1201 }, (_, index) => `item-${index}`);
    storage.setItem(bibleDeviceKey("ana"), JSON.stringify({ saved: ids.map((id) => ({ ...onDevice, id })) }));
    const { fetcher, calls } = server();
    await createServerBibleClient({ fetcher, storage, owner: "ana" }).personal.listSaved();
    const sends = calls.filter((call) => call.path.endsWith("/upload")).map((call) => call.body as { items: { id: string }[] });
    expect(sends.map((body) => body.items.length)).toEqual([500, 500, 201]);
    expect(sends.flatMap((body) => body.items.map((item) => item.id))).toEqual(ids);
    for (const body of sends) expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(UPLOAD_BODY_LIMIT);

    const one = stored(), refusing = server({ uploadFails: 413 });
    let told = 0;
    const client = createServerBibleClient({ fetcher: refusing.fetcher, storage: one, owner: "ana", onTooLong: () => told++ });
    await client.personal.listSaved();
    await client.personal.listSaved();
    expect(refusing.calls.filter((call) => call.path.endsWith("/upload"))).toHaveLength(1);
    expect(onThisDevice(one).saved).toHaveLength(1);
    expect(told).toBe(1);
  });

  it("sets refused items aside, keeps them and does not send them again", async () => {
    const storage = memoryStorage(), bad = { ...onDevice, id: "device-bad", range: { book: "XYZ", chapter: 1, verse: 1 } };
    storage.setItem(bibleDeviceKey("ana"), JSON.stringify({ saved: [onDevice, bad, { ...onDevice, id: "device-3", range: { ...range, verse: 3 } }] }));
    const { fetcher, calls } = server({ refuse: ["device-bad"] });
    const client = createServerBibleClient({ fetcher, storage, owner: "ana" });
    expect(await client.personal.listSaved()).toEqual([serverItem]);
    await client.personal.saveSettings({ theme: "sepia" });
    await client.personal.listSaved();
    // A new visit does not send it either.
    await createServerBibleClient({ fetcher, storage, owner: "ana" }).personal.listSaved();
    expect(calls.filter((call) => call.path.endsWith("/upload"))).toHaveLength(1);
    expect(onThisDevice(storage).saved).toEqual([bad]);
  });

  it("saves, edits and removes through the account routes", async () => {
    const { fetcher, calls } = server(), client = createServerBibleClient({ fetcher, storage: memoryStorage(), owner: "ana" });
    await client.personal.addBookmark("KJV", range);
    await client.personal.setHighlight("KJV", range, "rose");
    await client.personal.saveReflection("KJV", range, "Edited", serverItem.id);
    await client.personal.remove(serverItem.id);
    expect(calls.map((call) => [call.method, call.body])).toEqual([
      ["POST", { kind: "bookmark", version: "KJV", range }], ["POST", { kind: "highlight", version: "KJV", range, color: "rose" }],
      ["POST", { kind: "reflection", version: "KJV", range, text: "Edited", id: serverItem.id }], ["DELETE", { id: serverItem.id }]]);
  });

  it("never sends a visitor's requests to the account routes", async () => {
    const { fetcher, calls } = server(), client = createServerBibleClient({ fetcher, storage: memoryStorage(), owner: null });
    expect(await client.personal.listSaved()).toEqual([]);
    expect(await client.personal.listForChapter("KJV", { book: "JHN", chapter: 1 })).toEqual([]);
    expect(calls).toEqual([]);
  });
});
