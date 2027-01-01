import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmMedia, prepareMedia, publicPicturePolicy, storedFilePolicy, uploadMany, uploadOne, type MediaTarget } from "../../src/lib/media-upload";
import { hasHiddenData } from "../../src/lib/public-picture";

const put = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/put-file", async () => ({ ...await vi.importActual<object>("@/lib/put-file"), putFile: put.send }));
import { PutError } from "../../src/lib/put-file";

const mb = 1024 * 1024;
const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xda, 0, 2, 9, 0xff, 0xd9];
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const webp = [...Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1")];
/** Bytes that start as given and are padded to a size. */
const bytes = (head: number[] | string, size = 0) => { const start = typeof head === "string" ? [...Buffer.from(head, "latin1")] : head, all = new Uint8Array(Math.max(size, start.length)); all.set(start); return all; };
const file = (name: string, type: string, head: number[] | string = jpeg, size = 0) => new File([bytes(head, size)], name, { type });
const read = async (one: Blob) => new Uint8Array(await one.arrayBuffer());

// A stand-in for the browser's own decoder and canvas (the real ones are proven in tests/e2e). `weigh` says how heavy a written picture is.
const browser = { width: 4000, height: 3000, opens: true, weigh: (() => 1000) as (width: number, height: number, type: string, quality: number) => number, drawn: [] as [number, number][] };
beforeEach(() => {
  Object.assign(browser, { width: 4000, height: 3000, opens: true, weigh: () => 1000, drawn: [] });
  vi.stubGlobal("createImageBitmap", async () => { if (!browser.opens) throw new Error("cannot decode"); return { width: browser.width, height: browser.height, close() {} }; });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {} }),
    toBlob(this: { width: number; height: number }, done: (blob: Blob) => void, type: string, quality: number) {
      browser.drawn.push([this.width, this.height]);
      done(new Blob([bytes(type === "image/jpeg" ? jpeg : type === "image/png" ? png : webp, browser.weigh(this.width, this.height, type, quality))], { type }));
    } }) });
});
afterEach(() => { vi.unstubAllGlobals(); put.send.mockReset(); });

describe("what a chosen picture is", () => {
  it.each([
    ["an empty type", file("1000012345.jpg", ""), "1000012345.jpg", "image/jpeg"],
    ["octet-stream", file("a.jpg", "application/octet-stream"), "a.jpg", "image/jpeg"],
    ["image/jpg", file("a.jpg", "image/jpg"), "a.jpg", "image/jpeg"],
    [".jfif", file("a.jfif", "image/jpeg"), "a.jpg", "image/jpeg"],
    ["no extension", file("1000012345", "image/jpeg"), "1000012345.jpg", "image/jpeg"],
    ["a wrong extension", file("a.png", "image/jpeg"), "a.jpg", "image/jpeg"],
    ["a wrong type and extension", file("a.jpg", "image/jpeg", png), "a.png", "image/png"],
    ["a WebP with no name to speak of", file("..", "", webp), "...webp", "image/webp"],
  ])("takes a real picture handed over with %s", async (_, chosen, name, type) => {
    const ready = await prepareMedia(chosen, publicPicturePolicy);
    expect(ready.ok && [ready.file.name, ready.file.type]).toEqual([name, type]);
  });
  it("makes a photo over the server's limit small enough instead of refusing it", async () => {
    browser.weigh = (_w, _h, _t, quality) => quality > 0.9 ? 12 * mb : 3 * mb;
    const ready = await prepareMedia(file("large.jpg", "image/jpeg", jpeg, 15 * mb), publicPicturePolicy);
    expect(ready.ok && ready.file.size).toBe(3 * mb);
  });
  it("draws a PNG smaller when writing it made it heavier than the limit", async () => {
    browser.weigh = (width, height) => width * height;
    const ready = await prepareMedia(file("shot.png", "image/png", png, 4 * mb), publicPicturePolicy);
    expect(ready.ok && ready.file.type).toBe("image/png");
    expect(ready.ok && ready.file.size).toBeLessThanOrEqual(publicPicturePolicy.outputMaxBytes);
    expect(browser.drawn[0]).toEqual([4000, 3000]); expect(browser.drawn.at(-1)![0]).toBeLessThan(4000);
  });
  it("says so when a picture cannot be made small enough", async () => {
    browser.weigh = () => 11 * mb;
    expect(await prepareMedia(file("shot.png", "image/png", png), publicPicturePolicy)).toEqual({ ok: false, problem: "outputTooLarge" });
  });
  it("tells an empty, a far too large, a HEIC, another and an unreadable file apart", async () => {
    const problem = async (chosen: File) => { const ready = await prepareMedia(chosen, publicPicturePolicy); return ready.ok ? null : ready.problem; };
    expect(await problem(new File([], "a.jpg", { type: "image/jpeg" }))).toBe("empty");
    expect(await problem(file("a.jpg", "image/jpeg", jpeg, 40 * mb + 1))).toBe("sourceTooLarge");
    for (const type of ["image/heic", "image/jpeg", ""]) expect(await problem(file("a.heic", type, "\0\0\0\x18ftypheic"))).toBe("heic");
    expect(await problem(file("a.jpg", "image/jpeg", "GIF89a"))).toBe("type");
    expect(await problem(file("a.jpg", "image/jpeg", "<script>alert(1)</script>"))).toBe("type");
    expect(await problem(file("a.pdf", "application/pdf", "%PDF-1.7"))).toBe("type");
    browser.opens = false; expect(await problem(file("a.jpg", "image/jpeg"))).toBe("unreadable");
  });
  const over = 10 * mb + 1;
  it("does not open a large file with too many pixels, whether its header says so or only the picture does", async () => {
    const opened = vi.fn(); vi.stubGlobal("createImageBitmap", async () => { opened(); return { width: 20_000, height: 20_000, close() {} }; });
    const header = [...png, 0, 0, 0, 13, ...Buffer.from("IHDR"), 0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20];
    expect(await prepareMedia(file("a.png", "image/png", header, over), publicPicturePolicy)).toEqual({ ok: false, problem: "tooManyPixels" });
    const wide = (chunk: string, at: number, size: number[]) => { const all = bytes(`RIFF\0\0\0\0WEBP${chunk}`, over); all.set(size, at); return new File([all], "a.webp", { type: "image/webp" }); };
    expect(await prepareMedia(wide("VP8X", 24, [0x1f, 0x4e, 0, 0x1f, 0x4e, 0]), publicPicturePolicy)).toEqual({ ok: false, problem: "tooManyPixels" });
    expect(opened).not.toHaveBeenCalled();
    expect(await prepareMedia(file("a.jpg", "image/jpeg", jpeg, over), publicPicturePolicy)).toEqual({ ok: false, problem: "tooManyPixels" });
    expect(opened).toHaveBeenCalledOnce();
  });
  it.each([["72", 9000, 8000], ["108", 12_000, 9000]])("takes a %s megapixel photo of 10 MB or less, as before, and refuses the same picture in a larger file", async (_, width, height) => {
    Object.assign(browser, { width, height });
    const header = [...png, 0, 0, 0, 13, ...Buffer.from("IHDR"), 0, 0, width >> 8, width & 255, 0, 0, height >> 8, height & 255];
    expect((await prepareMedia(file("a.png", "image/png", header, 10 * mb), publicPicturePolicy)).ok).toBe(true);
    expect((await prepareMedia(file("a.jpg", "image/jpeg"), publicPicturePolicy)).ok).toBe(true);
    expect(await prepareMedia(file("a.png", "image/png", header, over), publicPicturePolicy)).toEqual({ ok: false, problem: "tooManyPixels" });
  });
  it("takes a 50 megapixel photo from a large file", async () => {
    Object.assign(browser, { width: 8160, height: 6120 });
    expect((await prepareMedia(file("a.jpg", "image/jpeg", jpeg, over), publicPicturePolicy)).ok).toBe(true);
  });
  it("asks for a smaller copy when a very large picture cannot be opened or drawn, and says unreadable for an ordinary one", async () => {
    browser.opens = false;
    const header = [...png, 0, 0, 0, 13, ...Buffer.from("IHDR"), 0, 0, 0x2e, 0xe0, 0, 0, 0x23, 0x28];
    expect(await prepareMedia(file("a.png", "image/png", header), publicPicturePolicy)).toEqual({ ok: false, problem: "tooManyPixels" });
    expect(await prepareMedia(file("a.jpg", "image/jpeg"), publicPicturePolicy)).toEqual({ ok: false, problem: "unreadable" });
  });
  it("says a moving WebP is not supported instead of keeping only its first picture", async () => {
    const moving = bytes("RIFF\0\0\0\0WEBPVP8X", 40); moving[20] = 0x02;
    expect(await prepareMedia(new File([moving], "wave.webp", { type: "image/webp" }), publicPicturePolicy)).toEqual({ ok: false, problem: "moving" });
    expect((await prepareMedia(new File([moving], "wave.webp", { type: "image/webp" }), storedFilePolicy)).ok).toBe(true);
    const still = bytes("RIFF\0\0\0\0WEBPVP8X", 40);
    expect((await prepareMedia(new File([still], "hall.webp", { type: "image/webp" }), publicPicturePolicy)).ok).toBe(true);
  });
  it("sends a photo without the place in it, even when the browser gave no type", async () => {
    const note = [...Buffer.from("Exif\0\0GPS-48.137N", "latin1")];
    const chosen = file("hall.jpg", "", [0xff, 0xd8, 0xff, 0xe1, 0, note.length + 2, ...note, ...jpeg.slice(2)]);
    expect(hasHiddenData(await read(chosen))).toBe(true);
    const ready = await prepareMedia(chosen, publicPicturePolicy);
    if (!ready.ok) throw new Error(ready.problem);
    const sent = await read(ready.file);
    expect(hasHiddenData(sent)).toBe(false);
    expect(Buffer.from(sent).includes("GPS")).toBe(false);
  });
});

describe("a file that is kept as it is", () => {
  it("changes no byte of a picture or a PDF, only a wrong type or ending", async () => {
    const note = file("place.JPG", "", [0xff, 0xd8, 0xff, 0xe1, 0, 8, ...Buffer.from("Exif\0\0", "latin1"), ...jpeg.slice(2)]);
    for (const [chosen, name, type] of [[note, "place.JPG", "image/jpeg"], [file("Plan", "application/octet-stream", "%PDF-1.7 body"), "Plan.pdf", "application/pdf"], [file("a.pdf", "", "%PDF-1.7"), "a.pdf", "application/pdf"]] as const) {
      const ready = await prepareMedia(chosen, storedFilePolicy);
      if (!ready.ok) throw new Error(ready.problem);
      expect([ready.file.name, ready.file.type]).toEqual([name, type]);
      expect(await read(ready.file)).toEqual(await read(chosen));
    }
    expect(browser.drawn).toEqual([]);
  });
  it("is held to the stored limit, since it cannot be made smaller", async () => {
    expect(await prepareMedia(file("a.jpg", "image/jpeg", jpeg, 10 * mb + 1), storedFilePolicy)).toEqual({ ok: false, problem: "sourceTooLarge" });
  });
  it("takes text only when it says it is text and is named so, and a PDF only from its first byte", async () => {
    const ok = async (chosen: File) => (await prepareMedia(chosen, storedFilePolicy)).ok;
    expect(await ok(file("notes.txt", "text/plain", "hello"))).toBe(true);
    expect(await ok(file("notes.txt", "", "hello"))).toBe(true);
    for (const [name, type] of [["page.html", "text/html"], ["page.html", ""], ["page.html", "text/plain"], ["notes", "text/plain"], ["notes.txt", "text/html"], ["notes.txt", "application/octet-stream"]]) expect(await ok(file(name, type, "<b>hello</b>")), `${name} ${type}`).toBe(false);
    expect(await ok(file("a.pdf", "application/pdf", "\n%PDF-1.7"))).toBe(false);
  });
});

const target: MediaTarget = { visibility: "private", grantUrl: "/api/x/uploads", confirmUrl: (id) => `/api/x/uploads/${id}/confirm`, fields: { kind: "cover" } };
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const grant = (id = "f") => reply(200, { file: { id, status: "pending" }, upload: { url: "https://storage.invalid/", method: "PUT", headers: {} } });
const photo = () => file("a.jpg", "image/jpeg");
/** Answers each request in turn and keeps what was asked. */
function server(...answers: (Response | (() => Promise<Response>))[]) {
  const asked: { url: string; body: Record<string, unknown> | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => { asked.push({ url, body: init.body ? JSON.parse(String(init.body)) : null }); const answer = answers.shift(); if (!answer) throw new Error("unexpected request"); return typeof answer === "function" ? answer() : answer; });
  return asked;
}
const offline = async () => { throw new TypeError("offline"); };

describe("sending one file", () => {
  it("asks for a slot, sends, and has it checked", async () => {
    const asked = server(grant(), reply(200, { id: "f", status: "ready" })), phases: string[] = [];
    expect(await uploadOne(target, photo(), publicPicturePolicy, { onPhase: (phase) => phases.push(phase) })).toEqual({ ok: true, state: "ready", fileId: "f" });
    expect(phases).toEqual(["preparing", "uploading", "verifying"]);
    expect(asked.map((one) => one.url)).toEqual(["/api/x/uploads", "/api/x/uploads/f/confirm"]);
    expect(asked[0].body).toMatchObject({ kind: "cover", name: "a.jpg", mime: "image/jpeg" }); expect(asked[0].body).not.toHaveProperty("visibility");
  });
  it("says who may see the file where the route asks, as the target has it", async () => {
    for (const visibility of ["private", "public"] as const) {
      const asked = server(reply(500));
      await uploadOne({ ...target, visibility, sendsVisibility: true }, photo(), storedFilePolicy);
      expect(asked[0].body?.visibility).toBe(visibility);
    }
  });
  it("goes to no other site", async () => {
    const asked = server();
    for (const grantUrl of ["https://elsewhere.invalid/x", "//elsewhere.invalid/x", "/\\elsewhere.invalid/x"]) await expect(uploadOne({ ...target, grantUrl }, photo(), publicPicturePolicy)).rejects.toThrow();
    await expect(confirmMedia({ ...target, confirmUrl: () => "//elsewhere.invalid/" }, "f")).rejects.toThrow();
    expect(asked).toEqual([]);
  });
  it.each([
    [403, "plan_limit"], [403, "plan_feature"], [409, "storage_full"], [429, "storage_day"], [429, "storage_unfinished"],
  ])("gives the server's sentence for a reached limit (%i %s)", async (status, reason) => {
    server(reply(status, { error: "Your plan has no room for this.", details: { reason } }));
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "quota", message: "Your plan has no room for this.", retry: "none" });
  });
  it("does not call another refusal a limit", async () => {
    for (const [status, body, problem] of [[403, { error: "No access." }, "failed"], [409, { error: "Changed." }, "stale"], [400, { error: "Check the details." }, "rejected"], [500, {}, "failed"]] as const) {
      server(reply(status, body));
      expect(await uploadOne(target, photo(), publicPicturePolicy)).toMatchObject({ ok: false, problem });
    }
  });
  it("offers the check alone again only once the bytes were sent", async () => {
    server(grant(), offline);
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "interrupted", fileId: "f", retry: "confirm" });
    put.send.mockRejectedValueOnce(new PutError("FAILED")); server(grant());
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "failed", retry: "upload" });
  });
  it("answers instead of breaking when the phone cannot work out the checksum", async () => {
    vi.spyOn(crypto.subtle, "digest").mockRejectedValueOnce(new Error("out of memory")); const asked = server();
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "unreadable", retry: "none" });
    expect(asked).toEqual([]);
  });
  it("keeps a file still being checked and one that was blocked apart", async () => {
    server(grant(), reply(200, { id: "f", status: "uploaded" })); expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: true, state: "checking", fileId: "f" });
    server(grant(), reply(200, { id: "f", status: "quarantined" })); expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "blocked", fileId: "f", retry: "none" });
  });
});

describe("when the answer to the transfer is lost", () => {
  it("finds the file that arrived all the same", async () => {
    put.send.mockRejectedValueOnce(new PutError("CONNECTION"));
    const asked = server(grant(), reply(200, { id: "f", status: "ready" }));
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: true, state: "ready", fileId: "f" });
    expect(asked).toHaveLength(2);
  });
  it("starts anew when the server says it is not there", async () => {
    put.send.mockRejectedValueOnce(new PutError("CONNECTION")); server(grant(), reply(409));
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "interrupted", retry: "upload" });
  });
  it("asks first the next time when nobody answered, and takes a new slot only if it is not there", async () => {
    put.send.mockRejectedValueOnce(new PutError("CONNECTION")); server(grant(), offline);
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "interrupted", retry: "upload", resume: "f" });
    // A server in trouble has not said that the file is missing.
    for (const status of [500, 429]) {
      put.send.mockRejectedValueOnce(new PutError("CONNECTION")); server(grant(), reply(status));
      expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "interrupted", retry: "upload", resume: "f" });
    }
    const there = server(reply(200, { id: "f", status: "ready" }));
    expect(await uploadOne(target, photo(), publicPicturePolicy, { resume: "f" })).toEqual({ ok: true, state: "ready", fileId: "f" });
    expect(there).toHaveLength(1);
    const gone = server(reply(409), grant("g"), reply(200, { id: "g", status: "ready" }));
    expect(await uploadOne(target, photo(), publicPicturePolicy, { resume: "f" })).toEqual({ ok: true, state: "ready", fileId: "g" });
    expect(gone.map((one) => one.url)).toEqual(["/api/x/uploads/f/confirm", "/api/x/uploads", "/api/x/uploads/g/confirm"]);
  });
  it("asks nothing after the person stopped it", async () => {
    put.send.mockRejectedValueOnce(new PutError("ABORTED")); const asked = server(grant());
    expect(await uploadOne(target, photo(), publicPicturePolicy)).toEqual({ ok: false, problem: "interrupted", retry: "upload" });
    expect(asked).toHaveLength(1);
  });
});

describe("sending several", () => {
  /** Slots are given by file name; `answer` may refuse one. */
  function many(answer: (name: string) => Response | null = () => null) {
    const started: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith("/confirm")) return reply(200, { id: url.split("/").at(-2), status: "ready" });
      const { name } = JSON.parse(String(init.body)) as { name: string }; started.push(name);
      return answer(name) ?? grant(name);
    });
    return started;
  }
  const files = (count: number) => Array.from({ length: count }, (_, index) => file(`${index}.jpg`, "image/jpeg"));
  it("gives one result each, in order; one that fails does not lose the others", async () => {
    many((name) => name === "1.jpg" ? reply(400) : null);
    const done: number[] = [], results = await uploadMany(target, files(4), publicPicturePolicy, { room: 12, onDone: (index) => done.push(index) });
    expect(results.map((one) => one.ok ? one.fileId : one.problem)).toEqual(["0.jpg", "rejected", "2.jpg", "3.jpg"]);
    expect(done.sort()).toEqual([0, 1, 2, 3]);
  });
  it("keeps the other results when one file breaks in an unforeseen way", async () => {
    many(); const chosen = files(4);
    Object.defineProperty(chosen[1], "name", { get() { throw new Error("gone"); } });
    const results = await uploadMany(target, chosen, publicPicturePolicy, { room: 12 });
    expect(results.map((one) => one.ok ? one.fileId : one.problem)).toEqual(["0.jpg", "failed", "2.jpg", "3.jpg"]);
  });
  it("sends no more than there is room for", async () => {
    const started = many(), results = await uploadMany(target, files(5), publicPicturePolicy, { room: 2 });
    expect(started.sort()).toEqual(["0.jpg", "1.jpg"]);
    expect(results.map((one) => one.ok ? "sent" : one.problem)).toEqual(["sent", "sent", "room", "room", "room"]);
  });
  it("starts no further file after a reached limit, and gives the same sentence for the rest", async () => {
    const started = many((name) => name === "0.jpg" ? reply(429, { error: "Today's upload limit is reached." }) : null);
    const results = await uploadMany(target, files(6), publicPicturePolicy, { room: 12 });
    expect(started.length).toBeLessThan(6);
    expect(results.at(-1)).toEqual({ ok: false, problem: "quota", message: "Today's upload limit is reached.", retry: "none" });
    expect(results).toHaveLength(6);
  });
});

describe("where an upload is sent", () => {
  it.each(["/\t/elsewhere.example", "/\n/elsewhere.example", "/\r\\elsewhere.example", "//elsewhere.example", "https://elsewhere.example/x"])("refuses %j before anything is asked", async (address) => {
    const asked = vi.fn(); vi.stubGlobal("fetch", asked);
    const target: MediaTarget = { visibility: "private", grantUrl: address, confirmUrl: () => address };
    await expect(uploadOne(target, file("a.jpg", "image/jpeg"), publicPicturePolicy)).rejects.toThrow("UPLOAD_ADDRESS_NOT_OURS");
    await expect(confirmMedia(target, "f1")).rejects.toThrow("UPLOAD_ADDRESS_NOT_OURS");
    expect(asked).not.toHaveBeenCalled();
  });
});
