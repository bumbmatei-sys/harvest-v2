import { describe, expect, it, vi } from "vitest";
import { keepDraft, keptDraft, saveDraft, type Step } from "@/lib/quick-drafts";
import { signOut } from "@/lib/sign-out";

describe("quick-create drafts", () => {
  it("forgets the remembered draft at sign-out, but not when the sign-out fails", async () => {
    keepDraft("t1:event", { title: "Youth night", url: "/e" });
    await signOut(async () => ({ error: "offline" }), { count: async () => 0 });
    expect(keptDraft("t1:event")).not.toBeNull();
    await signOut(async () => ({ error: null }), { count: async () => 0 });
    expect(keptDraft("t1:event")).toBeNull();
  });
  it("runs only the missing step on a retry and never creates twice", async () => {
    const create = vi.fn(async () => ({ ok: true as const, data: { id: "c1", version: 1 } }));
    const join = vi.fn(async () => ({ ok: true as const, version: 2 }));
    const picture = vi.fn().mockResolvedValueOnce({ ok: false, error: "scan" }).mockResolvedValue({ ok: true });
    const steps: Step[] = [{ id: "join", run: join }, { id: "picture", run: picture }];
    const first = await saveDraft(create, steps, null);
    expect(first).toMatchObject({ ok: false, failed: "picture", draft: { id: "c1", version: 2, done: ["join"] } });
    const second = await saveDraft(create, steps, first.draft);
    expect(second.ok).toBe(true);
    expect([create.mock.calls.length, join.mock.calls.length, picture.mock.calls.length]).toEqual([1, 1, 2]);
  });
  it("says it may be there after no answer, a server failure, or a conflict that follows one", async () => {
    for (const status of [0, 504]) expect(await saveDraft(async () => ({ ok: false, status, error: "x" }), [], null)).toMatchObject({ draft: null, maybeSaved: true });
    expect(await saveDraft(async () => ({ ok: false, status: 409, error: "x" }), [], null, true)).toMatchObject({ maybeSaved: true });
    expect(await saveDraft(async () => ({ ok: false, status: 409, error: "taken" }), [], null)).toMatchObject({ maybeSaved: false });
    expect(await saveDraft(async () => ({ ok: false, status: 403, error: "no" }), [], null)).toMatchObject({ maybeSaved: false });
  });
});

it("forgets the first run's typed text at sign-out: a tab can be shared", async () => {
  const stored = new Map<string, string>([["harvest:first-run", "{\"org\":\"Secret\"}"]]);
  vi.stubGlobal("window", { sessionStorage: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key), key: () => null, length: 0 },
    localStorage: { key: () => null, length: 0, getItem: () => null, removeItem: () => undefined } });
  await signOut(async () => ({ error: null }), { count: async () => 0 });
  vi.unstubAllGlobals();
  expect(stored.has("harvest:first-run")).toBe(false);
});
