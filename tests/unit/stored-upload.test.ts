import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadCatalogFile, withFile, type Requester } from "../../src/lib/stored-upload";

const put = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/lib/put-file", async () => ({ ...await vi.importActual<object>("@/lib/put-file"), putFile: put.send }));
import { PutError } from "../../src/lib/put-file";

const pdf = (name: string, type: string) => new File(["%PDF-1.7 synthetic"], name, { type });
type Sent = { path: string; body?: Record<string, unknown> };
/** The screen's request, answered from a list of statuses for the check. */
function server({ statuses = ["ready"], refuse }: { statuses?: string[]; refuse?: { status: number; error: string; details?: Record<string, string> } } = {}) {
  const sent: Sent[] = [];
  const request: Requester = async (path, init) => {
    sent.push({ path, body: init.body as Record<string, unknown> | undefined });
    if (path.endsWith("/confirm")) return { ok: true, data: { id: "f1", status: statuses.shift() ?? "ready" } };
    if (refuse) return { ok: false, ...refuse };
    return { ok: true, data: { file: { id: "f1", status: "pending" }, upload: { url: "/u", method: "PUT", headers: {} } } };
  };
  return { request, sent, slots: () => sent.filter((one) => !one.path.endsWith("/confirm")) };
}
afterEach(() => put.send.mockReset());

describe("a file for the ministry's Files", () => {
  it.each([["", "guide.pdf"], ["application/octet-stream", "guide.pdf"], ["application/pdf", "guide"], ["application/pdf", "guide.PDF"]])(
    "takes a PDF handed over as type %j, name %j, and stores it private", async (type, name) => {
      const { request, slots } = server();
      expect(await uploadCatalogFile(request, "t1", pdf(name, type))).toEqual({ ok: true, id: "f1", status: "ready" });
      expect(slots()[0].body).toMatchObject({ mime: "application/pdf", visibility: "private", size: 18 });
      expect(String(slots()[0].body?.name)).toMatch(/\.pdf$/i);
    });

  it("says which of the reasons it is, before anything is sent", async () => {
    const { request, sent } = server();
    for (const [chosen, problem] of [[new File([], "a.pdf"), "empty"], [new File([new Uint8Array(10 * 1024 * 1024 + 1)], "a.pdf"), "sourceTooLarge"], [new File(["GIF89a"], "a.gif", { type: "image/gif" }), "type"]] as const)
      expect(await uploadCatalogFile(request, "t1", chosen)).toEqual({ ok: false, problem });
    expect(sent).toEqual([]);
  });

  it("passes the server's own sentence on", async () => {
    const full = server({ refuse: { status: 409, error: "Storage is full.", details: { reason: "storage_full" } } });
    expect(await uploadCatalogFile(full.request, "t1", pdf("a.pdf", "application/pdf"))).toEqual({ ok: false, problem: "quota", error: "Storage is full." });
    const denied = server({ refuse: { status: 403, error: "Only editors can upload." } });
    expect(await uploadCatalogFile(denied.request, "t1", pdf("a.pdf", "application/pdf"))).toMatchObject({ ok: false, problem: "failed", error: "Only editors can upload." });
  });

  it("asks only for the check again while a file is still being checked", async () => {
    const { request, slots } = server({ statuses: ["uploaded", "ready"] });
    const first = await uploadCatalogFile(request, "t1", pdf("a.pdf", "application/pdf"));
    expect(first).toMatchObject({ ok: false, problem: "scanning" });
    expect(!first.ok && await first.again!()).toEqual({ ok: true, id: "f1", status: "ready" });
    expect(slots()).toHaveLength(1); expect(put.send).toHaveBeenCalledOnce();
  });

  it("offers nothing to repeat for a blocked file", async () => {
    const { request } = server({ statuses: ["quarantined"] });
    expect(await uploadCatalogFile(request, "t1", pdf("a.pdf", "application/pdf"))).toEqual({ ok: false, problem: "blocked" });
  });

  it("asks whether a file arrived before sending it again after a lost connection", async () => {
    let online = false;
    const inner = server();
    const request: Requester = async (path, init) => path.endsWith("/confirm") && !online ? { ok: false, status: 0, error: "offline" } : inner.request(path, init);
    put.send.mockRejectedValueOnce(new PutError("CONNECTION"));
    const first = await uploadCatalogFile(request, "t1", pdf("a.pdf", "application/pdf"));
    expect(first).toMatchObject({ ok: false, problem: "interrupted" });
    expect(first).not.toHaveProperty("error");
    online = true;
    expect(!first.ok && await first.again!()).toEqual({ ok: true, id: "f1", status: "ready" });
    expect(inner.slots()).toHaveLength(1); expect(put.send).toHaveBeenCalledOnce();
  });
});

describe("an upload added to a list", () => {
  it("is added to the list as it is now, replaces the file it was meant for, and never twice or past the limit", () => {
    expect(withFile(["quick"], "slow", 20)).toEqual(["quick", "slow"]);
    expect(withFile(["a", "b"], "new", 20, "a")).toEqual(["new", "b"]);
    expect(withFile(["b"], "new", 20, "a")).toEqual(["b", "new"]);
    expect(withFile(["new"], "new", 20)).toEqual(["new"]);
    expect(withFile(["a"], "new", 1)).toEqual(["a"]);
  });
});
