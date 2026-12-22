import { describe, expect, it } from "vitest";
import { placeAt, savePlace } from "@/lib/bible/reading-place";

const storage = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) }; };

describe("reading place", () => {
  it("keeps one place per address, the newest ten, and survives nonsense", () => {
    const tab = storage();
    for (let index = 0; index < 12; index++) savePlace(tab, `/bible?ref=PSA.${index}`, { chapter: `PSA.${index}`, offset: index });
    expect(placeAt(tab, "/bible?ref=PSA.1")).toBeNull();
    expect(placeAt(tab, "/bible?ref=PSA.11")).toEqual({ chapter: "PSA.11", offset: 11 });
    savePlace(tab, "/bible?ref=PSA.11", { chapter: "PSA.12", offset: -40 });
    expect(placeAt(tab, "/bible?ref=PSA.11")).toEqual({ chapter: "PSA.12", offset: -40 });
    tab.setItem("hv:view:bible-place", "{");
    expect(placeAt(tab, "/bible")).toBeNull();
  });
});
