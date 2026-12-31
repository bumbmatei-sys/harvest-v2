import { afterEach, describe, expect, it, vi } from "vitest";
import { createAutosave, ownSave, unanswered, type AutosaveResult } from "@/hooks/use-autosave";

afterEach(() => vi.useRealTimers());

describe("useAutosave scheduling", () => {
  it("saves only after a pause from the last change", async () => {
    vi.useFakeTimers();
    let draft = "first";
    const save = vi.fn(async () => { expect(draft).toBe("latest"); return true; });
    const autosave = createAutosave(save, 800);
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(700);
    draft = "latest";
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(799);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledOnce();
  });

  it("waits for a write in progress and respects the last change's debounce", async () => {
    vi.useFakeTimers();
    const first = Promise.withResolvers<AutosaveResult>();
    const save = vi.fn<() => Promise<AutosaveResult>>()
      .mockReturnValueOnce(first.promise).mockResolvedValue(true);
    const autosave = createAutosave(save, 800);

    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    autosave.schedule();
    await vi.advanceTimersByTimeAsync(800);
    expect(save).toHaveBeenCalledOnce();

    autosave.schedule();
    first.resolve(true);
    await vi.advanceTimersByTimeAsync(799);
    expect(save).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("retries a connection error on reconnect and stops after success", async () => {
    vi.useFakeTimers();
    const save = vi.fn<() => Promise<AutosaveResult>>().mockResolvedValueOnce("retry").mockResolvedValue(true);
    const autosave = createAutosave(save, 800);

    autosave.schedule();
    await vi.advanceTimersByTimeAsync(1600);
    expect(save).toHaveBeenCalledOnce();
    await expect(autosave.reconnect()).resolves.toBe(true);
    await expect(autosave.reconnect()).resolves.toBe(false);
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe("a save that got no answer", () => {
  it("counts a dropped connection and any failure of the server or a gateway, never a refusal", () => {
    expect([0, 500, 502, 503, 504].map(unanswered)).toEqual([true, true, true, true, true]);
    expect([400, 401, 409].map(unanswered)).toEqual([false, false, false]);
  });
  it("is this editor's own only when what is stored is one of the texts sent", async () => {
    const read = vi.fn(async () => "second"), same = (stored: string, body: string) => stored === body;
    expect(await ownSave([], read, same)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(await ownSave(["first", "second"], read, same)).toEqual({ stored: "second", body: "second" });
    expect(await ownSave(["first"], read, same)).toBeNull();
    expect(await ownSave(["first"], async () => null, same)).toBeNull();
  });
});
