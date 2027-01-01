import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmEventCover, coverFileProblem, sha256Hex, uploadEventCover } from "../../src/lib/event-cover";

// The re-encoding needs a browser's canvas (proven in tests/e2e/public-picture.spec.ts); here it passes the file on, or refuses it.
const picture = vi.hoisted(() => ({ refuse: false }));
vi.mock("@/lib/public-picture", async () => ({ ...await vi.importActual<object>("@/lib/public-picture"),
  withoutHiddenData: async (file: File) => { if (picture.refuse) throw new Error(); return new File([file], file.name, { type: file.type }); } }));
/** The first bytes of a PNG and of a WebP: a cover is known by its bytes. */
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), webp = new Uint8Array(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"));

const endpoint = "/api/workspaces/t/events/e";
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const hooks = () => ({ onPhase: vi.fn(), onProgress: vi.fn() });
afterEach(() => vi.unstubAllGlobals());

describe("cover file checks", () => {
  it("accepts JPG, PNG and WebP, also ones larger than what is stored: they are made smaller first", () => {
    expect(coverFileProblem({ name: "a.jpg", type: "image/jpeg", size: 1 })).toBeNull();
    expect(coverFileProblem({ name: "a.JPEG", type: "image/jpeg", size: 10 * 1024 * 1024 })).toBeNull();
    expect(coverFileProblem({ name: "a.png", type: "image/png", size: 5 })).toBeNull();
    expect(coverFileProblem({ name: "a.webp", type: "image/webp", size: 5 })).toBeNull();
    expect(coverFileProblem({ name: "a.png", type: "image/png", size: 40 * 1024 * 1024 })).toBeNull();
  });
  it("leaves a missing or odd type or name to the look at the bytes", () => {
    for (const [name, type] of [["1000012345", ""], ["a.jpg", "application/octet-stream"], ["a.jpg", "image/jpg"], ["a.jfif", "image/jpeg"], ["a.png", "image/jpeg"]]) expect(coverFileProblem({ name, type, size: 5 })).toBeNull();
  });
  it("refuses other types, an empty file and one over 40 MB", () => {
    expect(coverFileProblem({ name: "a.gif", type: "image/gif", size: 5 })).toBe("type");
    expect(coverFileProblem({ name: "a.pdf", type: "application/pdf", size: 5 })).toBe("type");
    expect(coverFileProblem({ name: "a.png", type: "image/png", size: 0 })).toBe("size");
    expect(coverFileProblem({ name: "a.png", type: "image/png", size: 40 * 1024 * 1024 + 1 })).toBe("size");
  });
  it("hashes to lowercase hex", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc").buffer as ArrayBuffer)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("cover upload", () => {
  it("starts nothing for a file the server would refuse", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const h = hooks();
    expect(await uploadEventCover(endpoint, new File(["x"], "a.gif", { type: "image/gif" }), h)).toEqual({ ok: false, problem: "type", reason: "type", retry: "none" });
    expect(fetchMock).not.toHaveBeenCalled(); expect(h.onPhase).not.toHaveBeenCalled();
  });
  it("sends nothing when the picture cannot be re-encoded on the device", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock); picture.refuse = true;
    expect(await uploadEventCover(endpoint, new File([png], "a.png", { type: "image/png" }), hooks())).toEqual({ ok: false, problem: "rejected", reason: "unreadable", retry: "none" });
    expect(fetchMock).not.toHaveBeenCalled(); picture.refuse = false;
  });
  it("sends the checksum, name, type and size when asking for a slot, and maps refusals", async () => {
    const calls: [string, RequestInit][] = [];
    const statuses = [400, 409, 500]; vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { calls.push([url, init]); return reply(statuses.shift()!); });
    const file = new File([png], "cover.png", { type: "image/png" });
    expect(await uploadEventCover(endpoint, file, hooks())).toEqual({ ok: false, problem: "rejected", reason: "rejected", retry: "none" });
    expect(await uploadEventCover(endpoint, file, hooks())).toEqual({ ok: false, problem: "stale", reason: "stale", retry: "none" });
    expect(await uploadEventCover(endpoint, file, hooks())).toEqual({ ok: false, problem: "failed", reason: "failed", retry: "upload" });
    expect(calls[0][0]).toBe(`${endpoint}/cover/uploads`);
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ kind: "cover", name: "cover.png", mime: "image/png", size: 8, checksum: await sha256Hex(png.buffer) });
  });
  it("says the server's own sentence for a reached limit, not that the page changed elsewhere", async () => {
    const file = new File([png], "cover.png", { type: "image/png" });
    vi.stubGlobal("fetch", async () => reply(409, { error: "This ministry's storage is full.", details: { reason: "storage_full" } }));
    expect(await uploadEventCover(endpoint, file, hooks())).toEqual({ ok: false, problem: "failed", reason: "quota", retry: "none", message: "This ministry's storage is full." });
    vi.stubGlobal("fetch", async () => reply(429, { error: "Today's upload limit is reached. Try again tomorrow.", details: { reason: "storage_day" } }));
    expect(await uploadEventCover(endpoint, file, hooks())).toEqual({ ok: false, problem: "failed", reason: "quota", retry: "none", message: "Today's upload limit is reached. Try again tomorrow." });
  });
  it("reports an interrupted request when the network fails while asking for a slot", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await uploadEventCover(endpoint, new File([webp], "c.webp", { type: "image/webp" }), hooks())).toEqual({ ok: false, problem: "interrupted", reason: "interrupted", retry: "upload" });
  });
});

describe("cover verification", () => {
  const confirmed = (status: string) => vi.stubGlobal("fetch", async () => reply(200, { id: "f", status }));
  it("tells ready, still scanning and failed apart", async () => {
    confirmed("ready"); expect(await confirmEventCover(endpoint, "f")).toEqual({ ok: true, state: "ready", fileId: "f" });
    confirmed("uploaded"); expect(await confirmEventCover(endpoint, "f")).toEqual({ ok: true, state: "scanning", fileId: "f" });
    confirmed("quarantined"); expect(await confirmEventCover(endpoint, "f")).toEqual({ ok: false, problem: "scan", reason: "blocked", retry: "none", fileId: "f" });
  });
  it("keeps the file id when verification cannot be reached, so Try again only repeats verification", async () => {
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    expect(await confirmEventCover(endpoint, "f")).toEqual({ ok: false, problem: "interrupted", reason: "interrupted", retry: "confirm", fileId: "f" });
    vi.stubGlobal("fetch", async () => reply(409));
    expect(await confirmEventCover(endpoint, "f")).toEqual({ ok: false, problem: "failed", reason: "failed", retry: "confirm", fileId: "f" });
  });
});
