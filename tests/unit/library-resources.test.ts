import { afterEach, describe, expect, it, vi } from "vitest";
import { plainName, productFileAddress, resourceHref, resourceKey, resourceKind, resourceSourceHref, type MyResource } from "../../src/lib/my-resources";
import { deleteOfflineFiles, forgetOtherPeople, forgetOthersAfterSignIn, listOfflineFiles, pruneOfflineFiles, readOfflineFile, removeOfflineFile, saveOfflineFile } from "../../src/lib/offline-files";
import { signOut } from "../../src/lib/sign-out";
import { checkOfflineAccess } from "../../src/lib/offline-access";
import { matchesResource } from "../../src/components/library/resources-list";

// Who the access check is told is signed in.
vi.mock("../../src/lib/auth-client", () => ({ authClient: { getSession: async () => ({ data: { user: { id: "user-now" } } }), signOut: async () => ({ error: null }) } }));

const lesson = "11111111-1111-4111-8111-111111111111", file = "22222222-2222-4222-8222-222222222222";
const resource = (patch: Partial<MyResource> = {}): MyResource => ({ key: resourceKey("lesson", "faith", file, lesson), source: "lesson", slug: "faith",
  itemTitle: "Foundations of faith", lessonId: lesson, lessonTitle: "Welcome", fileId: file, name: "workbook.pdf", mime: "application/pdf", size: 3072, title: "workbook", ministry: "Grace", hasCover: false, ...patch });

/** A small in-memory Cache Storage: enough of the browser API for the offline store. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const cache = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name)!;
    const url = (request: RequestInfo | URL) => new URL(typeof request === "string" ? request : request instanceof URL ? request.href : request.url, "https://harvest.test").href;
    return {
      put: async (request: RequestInfo, response: Response) => { entries.set(url(request), response); },
      match: async (request: RequestInfo) => entries.get(url(request))?.clone(),
      delete: async (request: RequestInfo) => entries.delete(url(request)),
      keys: async () => [...entries.keys()].map((href) => new Request(href)),
    };
  };
  return { stores, api: { open: async (name: string) => cache(name), keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name), has: async (name: string) => stores.has(name) } };
}

describe("Library resource helpers", () => {
  it("keys, links and kinds", () => {
    expect(resourceKey("lesson", "faith", file, lesson)).toBe(`lesson:faith:${lesson}:${file}`);
    expect(resourceKey("product", "guide", file)).toBe(`product:guide:${file}`);
    expect(resourceHref(resource())).toBe(`/account/resources/faith/${file}?lesson=${lesson}`);
    expect(resourceHref(resource({ source: "product", lessonId: null }))).toBe(`/account/resources/faith/${file}`);
    expect(resourceSourceHref(resource())).toBe(`/courses/faith/learn?lesson=${lesson}`);
    expect(resourceSourceHref(resource({ source: "product", lessonId: null }))).toBe("/products/faith");
    expect(resourceKind(resource())).toBe("document");
    expect(resourceKind(resource({ mime: "image/png" }))).toBe("media");
    expect(resourceKind(resource({ mime: null, name: "talk.MP3" }))).toBe("media");
    expect(resourceKind(resource({ mime: null, name: "guide.pdf" }))).toBe("document");
  });
  it("names a file without its ending and reads a product's file only through Harvest's own address", () => {
    expect([plainName("Psalms.pdf"), plainName("family.guide.docx"), plainName("notes"), plainName(".pdf")]).toEqual(["Psalms", "family.guide", "notes", ".pdf"]);
    expect(productFileAddress("guide", file)).toBe(`/api/catalog/guide/files/${file}/inline`);
  });
  it("searches name, item and lesson and filters by type", () => {
    expect(matchesResource(resource(), "all", "FOUNDATIONS")).toBe(true);
    expect(matchesResource(resource(), "all", "welc")).toBe(true);
    expect(matchesResource(resource(), "media", "")).toBe(false);
    expect(matchesResource(resource({ mime: "video/mp4" }), "media", "")).toBe(true);
    expect(matchesResource(resource(), "document", "nothing")).toBe(false);
  });
});

describe("offline copies", () => {
  it("never makes a store by only looking: a person with nothing saved leaves nothing behind", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("window", { caches: api });
    vi.stubGlobal("caches", api);
    expect(await listOfflineFiles("user-a")).toEqual([]);
    expect(await readOfflineFile("user-a", resource().key)).toBeNull();
    await removeOfflineFile("user-a", resource().key);
    expect([...stores.keys()]).toEqual([]);
  });
  it("after a session ends, the access check beside the clean-up leaves no store, whichever finishes first", async () => {
    const { stores, api } = fakeCaches();
    // Another person's copies are still here when the check looks, and are cleared while it waits for the server.
    stores.set("harvest-downloads-before", new Map());
    vi.stubGlobal("window", { caches: api, localStorage: { setItem: () => {}, removeItem: () => {} } });
    vi.stubGlobal("caches", api);
    vi.stubGlobal("fetch", vi.fn(async () => { await forgetOtherPeople("user-now"); return Response.json([]); }));
    await checkOfflineAccess();
    expect([...stores.keys()]).toEqual([]);
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it("saves, lists, reads, removes and prunes one person's copies; sign-out deletes every person's", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("window", { caches: api });
    vi.stubGlobal("caches", api);
    await saveOfflineFile("user-a", resource(), new Blob(["hello"]));
    const other = resource({ key: resourceKey("lesson", "faith", "33333333-3333-4333-8333-333333333333", lesson), name: "map.png", mime: "image/png" });
    await saveOfflineFile("user-a", other, new Blob(["png"]));
    await saveOfflineFile("user-b", resource(), new Blob(["b"]));
    const listed = await listOfflineFiles("user-a");
    expect(listed.map((row) => row.name).sort()).toEqual(["map.png", "workbook.pdf"]);
    expect(listed.find((row) => row.name === "workbook.pdf")).toMatchObject({ size: 5, itemTitle: "Foundations of faith", lessonTitle: "Welcome" });
    expect(await (await readOfflineFile("user-a", resource().key))?.text()).toBe("hello");
    await removeOfflineFile("user-a", other.key);
    expect((await listOfflineFiles("user-a")).map((row) => row.key)).toEqual([resource().key]);
    // Missing from the Library list but still served (the list stops at the newest items), or no clear answer: the copy stays.
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ items: [{ lessonId: lesson, fileId: file }] })));
    expect(await pruneOfflineFiles("user-a", new Set())).toHaveLength(1);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    expect(await pruneOfflineFiles("user-a", new Set())).toHaveLength(1);
    // Access ended: the copy goes; another person's copies are not touched.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    expect(await pruneOfflineFiles("user-a", new Set())).toEqual([]);
    expect(await listOfflineFiles("user-b")).toHaveLength(1);
    stores.set("harvest-offline-v2", new Map());
    await signOut(async () => ({ data: { success: true }, error: null }) as never, { count: async () => 0, ask: null });
    expect([...stores.keys()]).toEqual(["harvest-offline-v2"]);
  });
  it("keeps the 51st file when the Library list stops at 50 and the server still serves it", async () => {
    const { api } = fakeCaches();
    vi.stubGlobal("window", { caches: api });
    vi.stubGlobal("caches", api);
    const all = Array.from({ length: 51 }, (_, index) => resource({ key: `product:item-${index}:${file}`, source: "product", slug: `item-${index}`, lessonId: null }));
    for (const row of all) await saveOfflineFile("user-a", row, new Blob(["x"]));
    const asked = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", asked);
    expect(await pruneOfflineFiles("user-a", new Set(all.slice(0, 50).map((row) => row.key)))).toHaveLength(51);
    // Only the one missing from the list is asked about, without reading its bytes.
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith(`/api/catalog/item-50/files/${file}/inline`, expect.objectContaining({ method: "HEAD" }));
  });
  it("keeps only the signed-in person's copies when a Library screen opens (a session that ended without sign-out)", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("window", { caches: api });
    vi.stubGlobal("caches", api);
    await saveOfflineFile("user-a", resource(), new Blob(["a"]));
    await saveOfflineFile("user-b", resource(), new Blob(["b"]));
    await saveOfflineFile("user-c", resource(), new Blob(["c"]));
    stores.set("harvest-offline-v2", new Map());
    await forgetOtherPeople("user-b");
    expect([...stores.keys()].sort()).toEqual(["harvest-downloads-user-b", "harvest-offline-v2"]);
    expect(await (await readOfflineFile("user-b", resource().key))?.text()).toBe("b");
    expect(await listOfflineFiles("user-a")).toEqual([]);
    vi.stubGlobal("caches", undefined);
    await expect(forgetOtherPeople("user-b")).resolves.toBeUndefined();
  });
  it("keeps only the person who just signed in, from the sign-in answer, and never throws", async () => {
    const { stores, api } = fakeCaches();
    vi.stubGlobal("window", { caches: api });
    vi.stubGlobal("caches", api);
    await saveOfflineFile("user-a", resource(), new Blob(["a"]));
    await saveOfflineFile("user-b", resource(), new Blob(["b"]));
    stores.set("harvest-offline-v2", new Map());
    // No id in the answer: nothing is deleted.
    for (const data of [null, undefined, {}, { user: null }, { user: { id: "" } }, { user: { id: 7 } }]) await forgetOthersAfterSignIn(data);
    expect([...stores.keys()].sort()).toEqual(["harvest-downloads-user-a", "harvest-downloads-user-b", "harvest-offline-v2"]);
    await forgetOthersAfterSignIn({ token: "t", user: { id: "user-b", email: "b@example.test" } });
    expect([...stores.keys()].sort()).toEqual(["harvest-downloads-user-b", "harvest-offline-v2"]);
    vi.stubGlobal("caches", { keys: async () => { throw new Error("blocked"); } });
    await expect(forgetOthersAfterSignIn({ user: { id: "user-b" } })).resolves.toBeUndefined();
    await expect(forgetOthersAfterSignIn({ get user(): never { throw new Error("odd answer"); } })).resolves.toBeUndefined();
  });
  it("does nothing where the browser has no Cache Storage", async () => {
    vi.stubGlobal("window", {});
    expect(await listOfflineFiles("user-a")).toEqual([]);
    expect(await readOfflineFile("user-a", "x")).toBeNull();
    await expect(deleteOfflineFiles()).resolves.toBeUndefined();
  });
});
