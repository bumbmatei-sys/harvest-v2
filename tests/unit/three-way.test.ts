import { describe, expect, it } from "vitest";
import { settle, threeWay } from "@/lib/three-way";

const was = { name: "T", description: "", places: 1 };
const mine = { name: "Mine", description: "", places: 1 };
const theirs = { name: "Theirs", description: "Their long words", places: 1 };

describe("two saves of one form", () => {
  it("asks only about the fields both changed", () => {
    expect(threeWay(was, mine, theirs)).toEqual({ value: { name: "Mine", description: "Their long words", places: 1 }, clashes: ["name"] });
  });
  it("keeps what only one side changed, whichever is chosen", () => {
    const busy = { ...mine, places: 4 };
    expect(settle(was, busy, theirs, "mine")).toEqual({ name: "Mine", description: "Their long words", places: 4 });
    expect(settle(was, busy, theirs, "theirs")).toEqual({ name: "Theirs", description: "Their long words", places: 4 });
  });
});
