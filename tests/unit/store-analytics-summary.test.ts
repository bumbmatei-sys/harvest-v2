import { describe, expect, it } from "vitest";
import { storeAnalyticsSummary } from "../../src/lib/store-analytics";

const row = (id: string, kind: "course" | "product" | "community", count: number | null, title = id) => ({ id, title, kind, count });

describe("Store analytics summary (Harvest Mobile M8)", () => {
  it("adds courses and downloads as enrolments and communities as joins", () => {
    expect(storeAnalyticsSummary({ items: [row("a", "course", 7), row("b", "product", 5), row("c", "community", 12)] })).toMatchObject({ enrolments: 12, joins: 12 });
  });
  it("withholds a total that includes a withheld count, so the small number cannot be worked out", () => {
    const summary = storeAnalyticsSummary({ items: [row("a", "course", 7), row("b", "product", null), row("c", "community", 9)] });
    expect(summary.enrolments).toBeNull();
    expect(summary.joins).toBe(9);
  });
  it("reads an empty period as zero, not withheld", () => {
    expect(storeAnalyticsSummary({ items: [] })).toEqual({ enrolments: 0, joins: 0, top: [] });
  });
  it("ranks the top list largest first, withheld last, then by title, at most ten", () => {
    const items = [row("w", "course", null, "Alpha"), row("x", "community", 5, "Bravo"), row("y", "product", 9, "Charlie"), row("z", "course", 5, "Able"),
      ...Array.from({ length: 10 }, (_, i) => row(`f${i}`, "course", 6, `Filler ${i}`))];
    const top = storeAnalyticsSummary({ items }).top.map((item) => item.id);
    expect(top).toHaveLength(10);
    expect(top[0]).toBe("y");
    expect(top).not.toContain("w");
    expect(storeAnalyticsSummary({ items: items.slice(0, 4) }).top.map((item) => item.id)).toEqual(["y", "z", "x", "w"]);
  });
});
