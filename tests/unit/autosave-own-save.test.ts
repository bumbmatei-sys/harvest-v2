import { describe, expect, it, vi } from "vitest";
import { sendKeepingOwn } from "../../src/hooks/use-autosave";

const same = (stored: { words: string }, body: string) => stored.words === body;
const never = async () => null;

describe("a save that may already be stored", () => {
  it("keeps what went unanswered, and forgets it once a save is answered", async () => {
    const sent: string[] = [];
    await sendKeepingOwn(sent, "a", async () => ({ ok: false as const, status: 0 }), never, same);
    await sendKeepingOwn(sent, "b", async () => ({ ok: false as const, status: 502 }), never, same);
    expect(sent).toEqual(["a", "b"]);
    await sendKeepingOwn(sent, "c", async () => ({ ok: true as const }), never, same);
    expect(sent).toEqual([]);
  });
  it("recognizes a refusal as its own save when the stored record is one it sent", async () => {
    const sent = ["a"];
    const { own } = await sendKeepingOwn(sent, "ab", async () => ({ ok: false as const, status: 409 }), async () => ({ words: "a" }), same);
    expect(own).toEqual({ stored: { words: "a" }, body: "a" });
    expect(sent).toEqual([]);
  });
  it("leaves a colleague's change as a clash", async () => {
    const sent = ["a"], read = vi.fn(async () => ({ words: "theirs" }));
    expect((await sendKeepingOwn(sent, "ab", async () => ({ ok: false as const, status: 409 }), read, same)).own).toBeNull();
    expect(sent).toEqual(["a"]);
  });
  it("does not call it a clash when the record cannot be read back", async () => {
    const sent = ["a"];
    const { answer, own } = await sendKeepingOwn(sent, "ab", async () => ({ ok: false as const, status: 409 }), never, same);
    // Read as "no answer": the editor says it could not save and tries again, and what it sent is still remembered.
    expect(answer).toEqual({ ok: false, status: 0 });
    expect(own).toBeNull();
    expect(sent).toEqual(["a"]);
  });
  it("does not read anything when nothing went unanswered", async () => {
    const read = vi.fn(never);
    expect((await sendKeepingOwn([], "a", async () => ({ ok: false as const, status: 409 }), read, same)).own).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
});
