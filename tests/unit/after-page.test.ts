import { describe, expect, it } from "vitest";
import { keepAfterPage, withPageAfterWork } from "../../src/server/after-page";

describe("page after-work (Worker pages)", () => {
  it("runs queued work after the page, in order, before the request scope ends", async () => {
    const order: string[] = [];
    const result = await withPageAfterWork(async () => {
      expect(keepAfterPage(async () => { order.push("first"); keepAfterPage(async () => { order.push("queued by first"); }); })).toBe(true);
      await Promise.resolve();
      keepAfterPage(async () => { order.push("second"); });
      order.push("page");
      return "response";
    });
    expect(result).toBe("response");
    expect(order).toEqual(["page", "first", "second", "queued by first"]);
  });
  it("keeps going when a task fails and never fails the request", async () => {
    const ran: string[] = [];
    await expect(withPageAfterWork(async () => {
      keepAfterPage(async () => { throw new Error("database closed"); });
      keepAfterPage(async () => { ran.push("next"); });
    })).resolves.toBeUndefined();
    expect(ran).toEqual(["next"]);
  });
  it("runs nothing when the page itself fails", async () => {
    const ran: string[] = [];
    await expect(withPageAfterWork(async () => { keepAfterPage(async () => { ran.push("x"); }); throw new Error("page"); })).rejects.toThrow("page");
    expect(ran).toEqual([]);
  });
  it("answers false outside a Worker page request so the caller falls back to after()", () => {
    expect(keepAfterPage(async () => {})).toBe(false);
  });
});
