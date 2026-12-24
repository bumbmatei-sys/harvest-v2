import { describe, expect, it } from "vitest";
import { pickerCreateRow, pickerHighlight } from "@/components/crm/picker-highlight";

describe("the row Enter takes in a record picker", () => {
  const people = ["daniel", "dana"];
  it("is the first person, also under a New person row the list marks first", () => {
    expect(pickerHighlight({ active: "", moved: false, ids: people, creates: false })).toBe("daniel");
    expect(pickerHighlight({ active: pickerCreateRow, moved: false, ids: people, creates: true })).toBe("daniel");
  });
  it("is the first person again when a new search drops the marked one", () => {
    expect(pickerHighlight({ active: "dana", moved: false, ids: ["daniel"], creates: true })).toBe("daniel");
    expect(pickerHighlight({ active: "dana", moved: true, ids: ["daniel"], creates: false })).toBe("daniel");
  });
  it("stays where the person moved it, New person included", () => {
    expect(pickerHighlight({ active: "dana", moved: true, ids: people, creates: true })).toBe("dana");
    expect(pickerHighlight({ active: pickerCreateRow, moved: true, ids: people, creates: true })).toBe(pickerCreateRow);
  });
  it("is New person only when there is nobody to pick, and nothing when there is no such row", () => {
    expect(pickerHighlight({ active: "", moved: false, ids: [], creates: true })).toBe(pickerCreateRow);
    expect(pickerHighlight({ active: "dana", moved: true, ids: [], creates: false })).toBe("");
  });
});
