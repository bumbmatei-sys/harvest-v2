import { describe, expect, it } from "vitest";
import { createFormSender, proofRenewAfter, proofSettle } from "../../src/lib/form-sender";

type M = { proof: string; ministryName: string | null; blocks: { id: string; type: string; label?: string; text?: string }[] };
/** A server as the real one behaves: a proof lasts ten minutes and counts once; the same response sent again is accepted without a second copy. */
function world(questions = () => ["name"], words = () => "I agree", version = () => 1) {
  let clock = 0, made = 0, cut = false;
  const issued = new Map<string, number>(), made_for = new Map<string, number>(), stored = new Map<string, string>(), waits: number[] = [], shown: string[] = [], posted: string[] = [];
  const manifest = (): M => { const proof = `p${++made}`; issued.set(proof, clock); made_for.set(proof, version());
    return { proof, ministryName: "Synthetic Church", blocks: [...questions().map((id) => ({ id, type: "short" })), { id: "consent", type: "consent", label: words() }] }; };
  const sender = createFormSender<M>({
    first: manifest(), now: () => clock, wait: async (ms) => { waits.push(ms); clock += ms; }, load: async () => manifest(), onRenewed: (m) => shown.push(m.proof),
    post: async (m, answers) => {
      posted.push(m.proof);
      const text = JSON.stringify(answers);
      if (made_for.get(m.proof) !== version()) return { ok: false, status: 404 };
      if (Object.keys(answers as object).some((id) => id !== "consent" && !questions().includes(id))) return { ok: false, status: 400 };
      if (clock - issued.get(m.proof)! >= 600_000) return { ok: false, status: 400 };
      if (stored.has(m.proof) && stored.get(m.proof) !== text) return { ok: false, status: 409 };
      stored.set(m.proof, text);
      if (cut) { cut = false; throw new TypeError("connection lost"); }
      return { ok: true, status: 200 };
    },
  });
  return { sender, stored, waits, shown, posted, pass: (ms: number) => { clock += ms; }, cutNext: () => { cut = true; } };
}

describe("sending a hosted form", () => {
  it("takes a new proof for each next response", async () => {
    const w = world();
    await w.sender.send({ name: "Ana" });
    await w.sender.send({ name: "Ben" });
    expect(w.posted).toEqual(["p1", "p2"]);
    expect(w.stored.size).toBe(2);
  });
  it("renews a proof before it runs out, waits past the spam second, and sends what was typed", async () => {
    const w = world();
    w.pass(proofRenewAfter);
    await w.sender.send({ name: "Ana" });
    expect(w.posted).toEqual(["p2"]);
    expect(w.waits).toEqual([proofSettle]);
    expect(w.stored.get("p2")).toBe('{"name":"Ana"}');
  });
  it("keeps the same proof when only the connection failed, so nothing is stored twice", async () => {
    const w = world();
    w.cutNext();
    await expect(w.sender.send({ name: "Ana" })).rejects.toThrow("connection lost");
    w.pass(60_000);
    await w.sender.send({ name: "Ana" });
    expect(w.posted).toEqual(["p1", "p1"]);
    expect(w.stored.size).toBe(1);
  });
  it("renews once when the server turns a late retry down", async () => {
    const w = world();
    w.cutNext();
    await expect(w.sender.send({ name: "Ana" })).rejects.toThrow();
    w.pass(11 * 60_000);
    await w.sender.send({ name: "Ana" });
    expect(w.posted).toEqual(["p1", "p1", "p2"]);
  });
  it("sends nothing by itself when the form changed meanwhile: the visitor sees it and presses again", async () => {
    let questions = ["name"];
    const w = world(() => questions);
    w.pass(proofRenewAfter);
    questions = ["name", "phone"];
    await expect(w.sender.send({ name: "Ana" })).rejects.toThrow("CHANGED");
    expect(w.posted).toEqual([]);
    expect(w.shown).toEqual(["p2"]);
    w.pass(2_000);
    await w.sender.send({ name: "Ana" });
    expect(w.posted).toEqual(["p2"]);
  });
  it("sends with one press when the form was published again with the same questions", async () => {
    let published = 1;
    const w = world(() => ["name"], () => "I agree", () => published);
    published = 2;
    await w.sender.send({ name: "Ana" });
    expect(w.posted).toEqual(["p1", "p2"]);
    expect(w.stored.size).toBe(1);
  });
  it("shows a changed form first, then sends only the answers it still asks for, once", async () => {
    let published = 1, questions = ["name", "phone"], words = "I agree";
    const w = world(() => questions, () => words, () => published);
    published = 2; questions = ["name"]; words = "I agree to more";
    await expect(w.sender.send({ name: "Ana", phone: "1", consent: "yes" })).rejects.toThrow("CHANGED");
    await w.sender.send({ name: "Ana", phone: "1", consent: "yes" });
    expect(w.stored.size).toBe(1);
    expect(w.stored.get("p2")).toBe('{"name":"Ana","consent":"yes"}');
  });
});
