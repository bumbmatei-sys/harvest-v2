import { describe, expect, it } from "vitest";
import { homeNotices } from "../../src/lib/home-notices";

describe("Home's Needs attention", () => {
  it("leaves out what My work shows before taking the newest, so older unread notices are not lost", () => {
    const notice = (id: string, unread = true) => ({ id, taskId: id, unread });
    // Newest first: the three newest are all in My work, two older unread ones are not.
    const items = [notice("a"), notice("b"), notice("c"), notice("d"), notice("e"), notice("f", false)];
    const shown = homeNotices(items, 5, new Set(["a", "b", "c"]));
    expect(shown.items.map((item) => item.id)).toEqual(["d", "e", "f"]);
    expect(shown.unread).toBe(2);
    expect(homeNotices(items, 5, new Set()).items.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });
});
