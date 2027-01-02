import { describe, expect, it } from "vitest";
import { moveInTab, placeInTab } from "@/lib/bio-tab-order";

const block = (id: string, tab: string) => ({ id, tab });
const list = [block("a", "home"), block("x", "partnership"), block("b", "home"), block("y", "partnership"), block("c", "home")];
const inTab = (blocks: { id: string; tab: string }[], tab: string) => blocks.filter((b) => b.tab === tab).map((b) => b.id);

describe("moveInTab", () => {
  it("moves a block past its neighbour on the same tab, leaving the other tabs as they were", () => {
    const moved = moveInTab(list, "b", 1);
    expect(inTab(moved, "home")).toEqual(["a", "c", "b"]);
    expect(inTab(moved, "partnership")).toEqual(["x", "y"]);
  });
  it("does nothing past either end of its tab, even with other tabs' blocks beyond", () => {
    expect(moveInTab(list, "x", -1)).toEqual(list);
    expect(moveInTab(list, "c", 1)).toEqual(list);
    expect(moveInTab(list, "missing", 1)).toEqual(list);
  });
});

describe("placeInTab", () => {
  it("puts a block before another one and gives it that tab", () => {
    const moved = placeInTab(list, "a", "partnership", "y");
    expect(inTab(moved, "partnership")).toEqual(["x", "a", "y"]);
    expect(inTab(moved, "home")).toEqual(["b", "c"]);
  });
  it("puts it after the tab's last block when no place is named, and at the end for an empty tab", () => {
    expect(inTab(placeInTab(list, "a", "partnership", null), "partnership")).toEqual(["x", "y", "a"]);
    expect(placeInTab(list, "a", "new", null).map((b) => b.id)).toEqual(["x", "b", "y", "c", "a"]);
  });
  it("reorders within the same tab", () => {
    expect(inTab(placeInTab(list, "c", "home", "a"), "home")).toEqual(["c", "a", "b"]);
  });
  it("goes back where it was: the tab and the block that followed", () => {
    const moved = placeInTab(list, "b", "partnership", null);
    expect(inTab(placeInTab(moved, "b", "home", "c"), "home")).toEqual(["a", "b", "c"]);
  });
});
