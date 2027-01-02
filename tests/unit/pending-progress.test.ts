import { describe, expect, it } from "vitest";
import { dropPart, keepPart, pendingParts } from "../../src/lib/bible/pending-progress";
import { bibleDeviceKey, deleteBibleDeviceData, forgetOtherBibleData, type DeviceStorage } from "../../src/lib/bible/device-store";

function memory(): DeviceStorage {
  const held = new Map<string, string>();
  return { getItem: (key) => held.get(key) ?? null, setItem: (key, value) => { held.set(key, value); }, removeItem: (key) => { held.delete(key); },
    key: (index) => [...held.keys()][index] ?? null, get length() { return held.size; } };
}
const item = { plan: "p", day: 1, part: "devotional" };

describe("reading progress kept on the device", () => {
  it("is kept once and dropped when saved", () => {
    const storage = memory();
    keepPart("a", item, storage); keepPart("a", item, storage); keepPart("a", { ...item, part: "PSA.100" }, storage);
    expect(pendingParts("a", storage)).toHaveLength(2);
    dropPart("a", item, storage);
    expect(pendingParts("a", storage)).toEqual([{ ...item, part: "PSA.100" }]);
  });
  it("stays while the same person reads on, and goes with another person or with sign-out", () => {
    const storage = memory();
    keepPart("abc", item, storage);
    forgetOtherBibleData("abc", storage);
    expect(pendingParts("abc", storage)).toEqual([item]);
    // An id that only begins the same is somebody else.
    forgetOtherBibleData("ab", storage);
    expect(pendingParts("abc", storage)).toEqual([]);
    keepPart("abc", item, storage);
    storage.setItem(bibleDeviceKey("abc"), "{}");
    deleteBibleDeviceData(storage);
    expect(storage.length).toBe(0);
  });
});
